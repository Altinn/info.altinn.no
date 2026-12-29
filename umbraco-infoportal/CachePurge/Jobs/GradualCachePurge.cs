using Microsoft.Extensions.Options;
using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.Jobs;

// Purges one step at a time, FullPurgeStepIntervalSeconds apart, so the pages are not all rebuilt against Umbraco at
// once. The queue is kept in memory: after a restart, what was left expires from the cache on its own (s-maxage).
public class GradualCachePurge : BackgroundService
{
    private readonly object _lock = new();
    private readonly SemaphoreSlim _signal = new(0);
    private readonly Queue<PurgeStep> _pending = new();
    private DateTimeOffset? _lastStepAt;
    private int _run;
    private int _position;
    private GradualCachePurgeStatus _status = GradualCachePurgeStatus.Idle;

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly TimeProvider _time;
    private readonly ILogger<GradualCachePurge> _logger;

    public GradualCachePurge(
        IServiceScopeFactory scopeFactory,
        IOptionsMonitor<CloudflareOptions> options,
        TimeProvider time,
        ILogger<GradualCachePurge> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options;
        _time = time;
        _logger = logger;
    }

    public GradualCachePurgeStatus Status
    {
        get { lock (_lock) return _status; }
    }

    // Drops what is left of a run in progress, as the new plan purges every page again. It goes on from where that run
    // was, so that the last sections get their turn when, for instance, an editor moves one page after another.
    public void StartFullPurge(IReadOnlyList<PurgeStep> steps, string reason)
    {
        if (steps.Count == 0) return;
        lock (_lock)
        {
            int start = _status.IsRunning ? _position % steps.Count : 0;
            _pending.Clear();
            _status = NewRun(reason, isWholeSite: true);
            _position = start;
            AddSteps([.. steps.Skip(start), .. steps.Take(start)]);
        }
        _signal.Release();
    }

    // Adds the steps to the run in progress, or starts a run. Leaves out what already waits, as an editor who renames
    // several help pages purges mostly the same addresses each time.
    public void Enqueue(IReadOnlyList<PurgeStep> steps, string reason)
    {
        lock (_lock)
        {
            steps = WithoutPending(steps);
            if (steps.Count == 0) return;

            if (!_status.IsRunning)
            {
                _status = NewRun(reason, isWholeSite: false);
                _position = 0;
            }
            AddSteps(steps);
        }
        _signal.Release();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await _signal.WaitAsync(stoppingToken);
            await RunPendingStepsAsync(stoppingToken);
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        int left;
        lock (_lock) left = _pending.Count;
        if (left > 0)
        {
            _logger.LogWarning(
                "Gradual cache purge stopped with {Steps} steps left; those pages stay cached until they expire", left);
        }
        await base.StopAsync(cancellationToken);
    }

    private async Task RunPendingStepsAsync(CancellationToken ct)
    {
        while (HasPendingSteps())
        {
            await WaitForIntervalAsync(ct);
            if (!TryTakeNextStep(out PurgeStep? step, out int run, out int number, out int total)) return;

            bool succeeded = await PurgeAsync(step, number, total, ct);
            CompleteStep(run, succeeded);
        }
    }

    // Taking the step after the wait means a full purge requested meanwhile starts with its own first step.
    private async Task WaitForIntervalAsync(CancellationToken ct)
    {
        TimeSpan interval = TimeSpan.FromSeconds(Math.Max(0, _options.CurrentValue.FullPurgeStepIntervalSeconds));
        if (_lastStepAt is not { } lastStepAt) return;

        DateTimeOffset nextAt = lastStepAt + interval;
        TimeSpan wait = nextAt - _time.GetUtcNow();
        if (wait <= TimeSpan.Zero) return;

        lock (_lock) _status = _status with { NextStepAt = nextAt };
        await Task.Delay(wait, _time, ct);
    }

    private async Task<bool> PurgeAsync(PurgeStep step, int number, int total, CancellationToken ct)
    {
        _lastStepAt = _time.GetUtcNow();
        try
        {
            using IServiceScope scope = _scopeFactory.CreateScope();
            ICloudflareCachePurgeService purge = scope.ServiceProvider.GetRequiredService<ICloudflareCachePurgeService>();
            await Task.WhenAll(purge.PurgePrefixesAsync(step.Prefixes, ct), purge.PurgeUrlsAsync(step.Urls, ct));
            _logger.LogInformation(
                "Gradual cache purge: step {Step} of {Total} done ({Prefixes} prefixes, {Urls} URLs)",
                number, total, step.Prefixes.Count, step.Urls.Count);
            return true;
        }
        // A cancelled request, such as from an HttpClient timeout, is a failed step too. Let through, it would stop Umbraco.
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            // SECURITY: no URLs in the log, as for the other purges.
            _logger.LogError(ex, "Gradual cache purge: step {Step} of {Total} failed", number, total);
            return false;
        }
    }

    private GradualCachePurgeStatus NewRun(string reason, bool isWholeSite)
    {
        _run++;
        // A run that replaces another still waits out the interval after that run's last step.
        DateTimeOffset? nextStepAt = _status.IsRunning ? _status.NextStepAt : null;
        return GradualCachePurgeStatus.Idle with
        {
            IsRunning = true,
            IsWholeSite = isWholeSite,
            Reason = reason,
            StartedAt = _time.GetUtcNow(),
            NextStepAt = nextStepAt,
        };
    }

    private IReadOnlyList<PurgeStep> WithoutPending(IReadOnlyList<PurgeStep> steps)
    {
        HashSet<string> prefixes = _pending.SelectMany(step => step.Prefixes).ToHashSet(StringComparer.Ordinal);
        HashSet<string> urls = _pending.SelectMany(step => step.Urls).ToHashSet(StringComparer.Ordinal);
        return steps
            .Select(step => new PurgeStep(
                step.Prefixes.Where(prefix => !prefixes.Contains(prefix)).ToArray(),
                step.Urls.Where(url => !urls.Contains(url)).ToArray()))
            .Where(step => step.Prefixes.Count + step.Urls.Count > 0)
            .ToList();
    }

    private void AddSteps(IReadOnlyList<PurgeStep> steps)
    {
        foreach (PurgeStep step in steps) _pending.Enqueue(step);
        _status = _status with { TotalSteps = _status.TotalSteps + steps.Count };
    }

    private bool HasPendingSteps()
    {
        lock (_lock) return _pending.Count > 0;
    }

    private bool TryTakeNextStep(out PurgeStep step, out int run, out int number, out int total)
    {
        lock (_lock)
        {
            run = _run;
            number = _status.CompletedSteps + _status.FailedSteps + 1;
            total = _status.TotalSteps;
            _position++;
            return _pending.TryDequeue(out step!);
        }
    }

    // A step of a run that a new full purge replaced while it ran does not count towards the new run.
    private void CompleteStep(int run, bool succeeded)
    {
        lock (_lock)
        {
            if (run != _run) return;

            _status = succeeded
                ? _status with { CompletedSteps = _status.CompletedSteps + 1, NextStepAt = null }
                : _status with { FailedSteps = _status.FailedSteps + 1, NextStepAt = null };

            if (_pending.Count == 0)
                _status = _status with { IsRunning = false, FinishedAt = _time.GetUtcNow() };
        }
    }
}

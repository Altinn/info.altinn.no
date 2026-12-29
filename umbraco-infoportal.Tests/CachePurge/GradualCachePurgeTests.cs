using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;
using Infoportal.Cms.CachePurge;
using Infoportal.Cms.CachePurge.Jobs;
using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

public sealed class GradualCachePurgeTests : IAsyncDisposable
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(60);

    private readonly FakeTimeProvider _time = new();
    private readonly RecordingPurgeService _cloudflare;
    private readonly GradualCachePurge _purge;

    public GradualCachePurgeTests()
    {
        _cloudflare = new RecordingPurgeService(_time);
        ServiceProvider services = new ServiceCollection()
            .AddSingleton<ICloudflareCachePurgeService>(_cloudflare)
            .BuildServiceProvider();
        CloudflareOptions options = new() { FullPurgeStepIntervalSeconds = (int)Interval.TotalSeconds };

        _purge = new GradualCachePurge(
            services.GetRequiredService<IServiceScopeFactory>(),
            new StaticOptionsMonitor(options),
            _time,
            NullLogger<GradualCachePurge>.Instance);
        _purge.StartAsync(CancellationToken.None).GetAwaiter().GetResult();
    }

    [Fact]
    public async Task Purges_the_first_step_at_once_and_each_next_step_one_interval_later()
    {
        DateTimeOffset startedAt = _time.GetUtcNow();
        _purge.StartFullPurge([Step("a"), Step("b")], "Backoffice");

        await WaitUntil(() => _cloudflare.Purges.Count == 1);
        await AdvanceUntil(() => !_purge.Status.IsRunning);

        Assert.Equal(["a", "b"], _cloudflare.Purges.Select(p => p.Prefix));
        Assert.Equal(startedAt, _cloudflare.Purges[0].At);
        Assert.True(_cloudflare.Purges[1].At - _cloudflare.Purges[0].At >= Interval);
        Assert.Equal(2, _purge.Status.CompletedSteps);
    }

    [Fact]
    public async Task A_new_full_purge_replaces_the_steps_left_of_the_one_running()
    {
        _purge.StartFullPurge([Step("a"), Step("b")], "Backoffice");
        await WaitUntil(() => _cloudflare.Purges.Count == 1);

        _purge.StartFullPurge([Step("c")], "Publish");
        await AdvanceUntil(() => !_purge.Status.IsRunning);

        Assert.Equal(["a", "c"], _cloudflare.Purges.Select(p => p.Prefix));
        Assert.Equal("Publish", _purge.Status.Reason);
        Assert.Equal(1, _purge.Status.TotalSteps);
        Assert.Equal(1, _purge.Status.CompletedSteps);
    }

    [Fact]
    public async Task Enqueued_steps_run_after_the_steps_of_the_run_in_progress()
    {
        _purge.StartFullPurge([Step("a"), Step("b")], "Backoffice");
        await WaitUntil(() => _cloudflare.Purges.Count == 1);

        _purge.Enqueue([Step("c")], "Publish");
        await AdvanceUntil(() => !_purge.Status.IsRunning);
        Assert.True(_purge.Status.IsWholeSite);

        Assert.Equal(["a", "b", "c"], _cloudflare.Purges.Select(p => p.Prefix));
        Assert.Equal(3, _purge.Status.TotalSteps);
    }

    [Fact]
    public async Task Enqueued_addresses_that_already_wait_are_not_added_again()
    {
        _purge.Enqueue([Step("a"), Step("b")], "Publish");
        await WaitUntil(() => _cloudflare.Purges.Count == 1);

        _purge.Enqueue([Step("a"), Step("b")], "Publish");
        await AdvanceUntil(() => !_purge.Status.IsRunning);

        Assert.Equal(["a", "b", "a"], _cloudflare.Purges.Select(p => p.Prefix));
    }

    [Fact]
    public void Only_a_full_purge_is_reported_as_covering_the_whole_site()
    {
        _purge.Enqueue([Step("a"), Step("b")], "Publish");
        Assert.False(_purge.Status.IsWholeSite);

        _purge.StartFullPurge([Step("c"), Step("d")], "Backoffice");
        Assert.True(_purge.Status.IsWholeSite);
    }

    [Fact]
    public async Task A_failed_step_is_counted_and_the_run_goes_on()
    {
        _cloudflare.FailOn = "a";
        _purge.StartFullPurge([Step("a"), Step("b")], "Backoffice");

        await AdvanceUntil(() => !_purge.Status.IsRunning);

        Assert.Equal(["a", "b"], _cloudflare.Purges.Select(p => p.Prefix));
        Assert.Equal(1, _purge.Status.FailedSteps);
        Assert.Equal(1, _purge.Status.CompletedSteps);
    }

    [Fact]
    public async Task A_step_that_times_out_does_not_stop_the_purge()
    {
        _cloudflare.FailOn = "a";
        _cloudflare.Failure = new TaskCanceledException("HttpClient.Timeout");
        _purge.StartFullPurge([Step("a"), Step("b")], "Backoffice");

        await AdvanceUntil(() => !_purge.Status.IsRunning);

        Assert.Equal(1, _purge.Status.FailedSteps);
        Assert.Equal(1, _purge.Status.CompletedSteps);
        Assert.False(_purge.ExecuteTask!.IsCompleted);
    }

    [Fact]
    public async Task A_new_full_purge_goes_on_from_where_the_one_running_was()
    {
        PurgeStep[] plan = [Step("a"), Step("b"), Step("c")];
        _purge.StartFullPurge(plan, "Move");
        await WaitUntil(() => _cloudflare.Purges.Count == 1);

        _purge.StartFullPurge(plan, "Move");
        await AdvanceUntil(() => !_purge.Status.IsRunning);

        Assert.Equal(["a", "b", "c", "a"], _cloudflare.Purges.Select(p => p.Prefix));
    }

    public async ValueTask DisposeAsync() => await _purge.StopAsync(CancellationToken.None);

    private static PurgeStep Step(string prefix) => new([prefix], []);

    private static async Task WaitUntil(Func<bool> condition)
    {
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(5));
        while (!condition())
            await Task.Delay(10, timeout.Token);
    }

    // Small steps, as a single jump can land between the service reading the clock and starting its timer.
    private async Task AdvanceUntil(Func<bool> condition)
    {
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(5));
        while (!condition())
        {
            _time.Advance(TimeSpan.FromSeconds(1));
            await Task.Delay(1, timeout.Token);
        }
    }

    private sealed class RecordingPurgeService(TimeProvider time) : ICloudflareCachePurgeService
    {
        private readonly List<(string Prefix, DateTimeOffset At)> _purges = [];

        public string? FailOn { get; set; }

        public Exception Failure { get; set; } = new HttpRequestException("Cloudflare is down");

        public IReadOnlyList<(string Prefix, DateTimeOffset At)> Purges
        {
            get { lock (_purges) return _purges.ToArray(); }
        }

        public Task PurgePrefixesAsync(IEnumerable<string> prefixes, CancellationToken ct = default)
        {
            string[] items = prefixes.ToArray();
            lock (_purges) _purges.AddRange(items.Select(prefix => (prefix, time.GetUtcNow())));
            return items.Contains(FailOn) ? Task.FromException(Failure) : Task.CompletedTask;
        }

        public Task PurgeUrlsAsync(IEnumerable<string> absoluteUrls, CancellationToken ct = default) => Task.CompletedTask;
    }

    private sealed class StaticOptionsMonitor(CloudflareOptions value) : IOptionsMonitor<CloudflareOptions>
    {
        public CloudflareOptions CurrentValue => value;
        public CloudflareOptions Get(string? name) => value;
        public IDisposable? OnChange(Action<CloudflareOptions, string?> listener) => null;
    }
}

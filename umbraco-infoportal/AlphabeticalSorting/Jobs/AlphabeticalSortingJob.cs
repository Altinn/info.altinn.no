using Infoportal.Cms.AlphabeticalSorting.Models;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Infrastructure.BackgroundJobs;

namespace Infoportal.Cms.AlphabeticalSorting.Jobs;

/// <summary>
/// Every night, puts the children of the nodes in <see cref="SortedParents"/> back in alphabetical order, so that
/// nodes editors have added or renamed since are where readers and editors expect them.
/// </summary>
public class AlphabeticalSortingJob : IDistributedBackgroundJob
{
    private readonly ChildSorter _sorter;
    private readonly IOptionsMonitor<AlphabeticalSortingOptions> _options;
    private readonly ILogger<AlphabeticalSortingJob> _logger;

    public AlphabeticalSortingJob(
        ChildSorter sorter,
        IOptionsMonitor<AlphabeticalSortingOptions> options,
        ILogger<AlphabeticalSortingJob> logger)
    {
        _sorter = sorter;
        _options = options;
        _logger = logger;
    }

    public string Name => "InfoportalAlphabeticalSorting";

    public TimeSpan Period => TimeSpan.FromDays(1);

    // Clock boundaries count from a UTC origin, so the job runs just after midnight UTC: 01:00 or 02:00 in Norway.
    public bool AlignToClock => true;

    public Task ExecuteAsync() => ExecuteAsync(CancellationToken.None);

    public Task ExecuteAsync(CancellationToken cancellationToken)
    {
        if (!_options.CurrentValue.Enabled)
        {
            return Task.CompletedTask;
        }

        if (!_sorter.DatabaseCanSortInNorwegian())
        {
            _logger.LogInformation("Alphabetical sorting skipped: it needs SQL Server, which can order names in Norwegian");
            return Task.CompletedTask;
        }

        _logger.LogInformation("Alphabetical sorting of {Count} parent nodes started", SortedParents.All.Count);
        Dictionary<SortOutcome, int> outcomes = SortAll(cancellationToken);
        _logger.LogInformation(
            "Alphabetical sorting finished: {Sorted} sorted, {AlreadySorted} already sorted, {NotFound} not found, {Failed} failed",
            outcomes.GetValueOrDefault(SortOutcome.Sorted),
            outcomes.GetValueOrDefault(SortOutcome.AlreadySorted),
            outcomes.GetValueOrDefault(SortOutcome.ParentNotFound),
            outcomes.GetValueOrDefault(SortOutcome.Failed));
        return Task.CompletedTask;
    }

    private Dictionary<SortOutcome, int> SortAll(CancellationToken cancellationToken)
    {
        var outcomes = new Dictionary<SortOutcome, int>();
        foreach (Guid parentKey in SortedParents.All)
        {
            cancellationToken.ThrowIfCancellationRequested();
            SortOutcome outcome = SortChildrenOf(parentKey);
            outcomes[outcome] = outcomes.GetValueOrDefault(outcome) + 1;
        }

        return outcomes;
    }

    private SortOutcome SortChildrenOf(Guid parentKey)
    {
        try
        {
            SortOutcome outcome = _sorter.SortChildrenOf(parentKey);
            LogUnexpected(parentKey, outcome);
            return outcome;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Alphabetical sorting of the children of {ParentKey} failed", parentKey);
            return SortOutcome.Failed;
        }
    }

    private void LogUnexpected(Guid parentKey, SortOutcome outcome)
    {
        if (outcome == SortOutcome.ParentNotFound)
        {
            _logger.LogWarning("Alphabetical sorting: parent node {ParentKey} does not exist or is in the recycle bin", parentKey);
        }
        else if (outcome == SortOutcome.Failed)
        {
            _logger.LogError("Alphabetical sorting of the children of {ParentKey} was cancelled", parentKey);
        }
    }
}

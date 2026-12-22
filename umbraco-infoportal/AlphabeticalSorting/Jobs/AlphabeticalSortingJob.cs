using Infoportal.Cms.AlphabeticalSorting.Models;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Infrastructure.BackgroundJobs;

namespace Infoportal.Cms.AlphabeticalSorting.Jobs;

/// <summary>
/// Every night, puts the children of the nodes that <see cref="SortingRules"/> match back in alphabetical order, so
/// that nodes editors have added or renamed since are where readers and editors expect them.
/// </summary>
public class AlphabeticalSortingJob : IDistributedBackgroundJob
{
    private readonly SortedParentFinder _finder;
    private readonly ChildSorter _sorter;
    private readonly IOptionsMonitor<AlphabeticalSortingOptions> _options;
    private readonly ILogger<AlphabeticalSortingJob> _logger;

    public AlphabeticalSortingJob(
        SortedParentFinder finder,
        ChildSorter sorter,
        IOptionsMonitor<AlphabeticalSortingOptions> options,
        ILogger<AlphabeticalSortingJob> logger)
    {
        _finder = finder;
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

        List<int> parentIds = _finder.FindSortedParentIds();
        _logger.LogInformation("Alphabetical sorting of {Count} parent nodes started", parentIds.Count);
        Dictionary<SortOutcome, int> outcomes = SortAll(parentIds, cancellationToken);
        _logger.LogInformation(
            "Alphabetical sorting finished: {Sorted} sorted, {AlreadySorted} already sorted, {Failed} failed",
            outcomes.GetValueOrDefault(SortOutcome.Sorted),
            outcomes.GetValueOrDefault(SortOutcome.AlreadySorted),
            outcomes.GetValueOrDefault(SortOutcome.Failed));
        return Task.CompletedTask;
    }

    private Dictionary<SortOutcome, int> SortAll(List<int> parentIds, CancellationToken cancellationToken)
    {
        var outcomes = new Dictionary<SortOutcome, int>();
        foreach (int parentId in parentIds)
        {
            cancellationToken.ThrowIfCancellationRequested();
            SortOutcome outcome = SortChildrenOf(parentId);
            outcomes[outcome] = outcomes.GetValueOrDefault(outcome) + 1;
        }

        return outcomes;
    }

    private SortOutcome SortChildrenOf(int parentId)
    {
        try
        {
            SortOutcome outcome = _sorter.SortChildrenOf(parentId);
            if (outcome == SortOutcome.Failed)
            {
                _logger.LogError("Alphabetical sorting of the children of node {ParentId} was cancelled", parentId);
            }

            return outcome;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Alphabetical sorting of the children of node {ParentId} failed", parentId);
            return SortOutcome.Failed;
        }
    }
}

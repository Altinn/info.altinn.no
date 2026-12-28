using Infoportal.Cms.AlphabeticalSorting.Models;

namespace Infoportal.Cms.AlphabeticalSorting.Services;

public class AlphabeticalSorter : IAlphabeticalSorter
{
    private readonly SortedParentFinder _finder;
    private readonly ChildSorter _sorter;
    private readonly ILogger<AlphabeticalSorter> _logger;

    public AlphabeticalSorter(SortedParentFinder finder, ChildSorter sorter, ILogger<AlphabeticalSorter> logger)
    {
        _finder = finder;
        _sorter = sorter;
        _logger = logger;
    }

    public bool CanSort() => _sorter.DatabaseCanSortInNorwegian();

    public SortingResult SortAll(CancellationToken cancellationToken)
    {
        List<int> parentIds = _finder.FindSortedParentIds();
        _logger.LogInformation("Alphabetical sorting of {Count} parent nodes started", parentIds.Count);
        Dictionary<SortOutcome, int> outcomes = SortChildrenOfAll(parentIds, cancellationToken);
        var result = new SortingResult
        {
            Completed = true,
            FinishedAt = DateTimeOffset.UtcNow,
            Sorted = outcomes.GetValueOrDefault(SortOutcome.Sorted),
            AlreadySorted = outcomes.GetValueOrDefault(SortOutcome.AlreadySorted),
            Failed = outcomes.GetValueOrDefault(SortOutcome.Failed),
        };
        _logger.LogInformation(
            "Alphabetical sorting finished: {Sorted} sorted, {AlreadySorted} already sorted, {Failed} failed",
            result.Sorted,
            result.AlreadySorted,
            result.Failed);
        return result;
    }

    private Dictionary<SortOutcome, int> SortChildrenOfAll(List<int> parentIds, CancellationToken cancellationToken)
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

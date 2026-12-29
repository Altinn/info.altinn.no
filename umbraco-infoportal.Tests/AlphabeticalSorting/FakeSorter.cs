using Infoportal.Cms.AlphabeticalSorting.Models;
using Infoportal.Cms.AlphabeticalSorting.Services;

namespace Infoportal.Cms.Tests.AlphabeticalSorting;

internal sealed class FakeSorter : IAlphabeticalSorter
{
    public bool DatabaseSupported { get; init; } = true;

    public Func<SortingResult> Sort { get; init; } = () => new SortingResult { Completed = true, Sorted = 3 };

    public int Runs { get; private set; }

    public bool CanSort() => DatabaseSupported;

    public SortingResult SortAll(CancellationToken cancellationToken)
    {
        Runs++;
        return Sort();
    }
}

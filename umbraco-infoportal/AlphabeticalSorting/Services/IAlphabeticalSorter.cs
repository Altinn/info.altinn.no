using Infoportal.Cms.AlphabeticalSorting.Models;

namespace Infoportal.Cms.AlphabeticalSorting.Services;

public interface IAlphabeticalSorter
{
    /// <summary>
    /// Whether the database can order names in Norwegian. SQLite, which runs locally, cannot.
    /// </summary>
    bool CanSort();

    /// <summary>
    /// Sorts the children of every node that <see cref="SortingRules"/> match. A node that fails does not stop the rest.
    /// </summary>
    SortingResult SortAll(CancellationToken cancellationToken);
}

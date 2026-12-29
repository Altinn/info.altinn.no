namespace Infoportal.Cms.AlphabeticalSorting;

public class AlphabeticalSortingOptions
{
    public const string SectionName = "AlphabeticalSorting";

    /// <summary>
    /// Whether the nightly job sorts the children of the nodes that Services/SortingRules.cs matches.
    /// Administrators can start the sorting in the backoffice either way.
    /// </summary>
    public bool Enabled { get; set; } = true;
}

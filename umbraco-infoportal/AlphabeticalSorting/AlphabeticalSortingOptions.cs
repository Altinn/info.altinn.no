namespace Infoportal.Cms.AlphabeticalSorting;

public class AlphabeticalSortingOptions
{
    public const string SectionName = "AlphabeticalSorting";

    /// <summary>
    /// Whether the nightly job sorts the children of the nodes in Resources/alphabetically-sorted-parents.csv.
    /// </summary>
    public bool Enabled { get; set; } = true;
}

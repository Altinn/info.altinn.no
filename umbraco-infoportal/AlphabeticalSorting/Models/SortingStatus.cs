namespace Infoportal.Cms.AlphabeticalSorting.Models;

public record SortingStatus
{
    public bool IsRunning { get; init; }

    /// <summary>
    /// The latest run that ended, nightly or manual. Umbraco deletes it after an hour, and it is null then.
    /// </summary>
    public SortingResult? LastRun { get; init; }
}

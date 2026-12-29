namespace Infoportal.Cms.AlphabeticalSorting.Models;

/// <summary>
/// What a run did. Stored with the long-running operation, so every server can show it.
/// </summary>
public record SortingResult
{
    /// <summary>
    /// False when the run stopped before it had been through every node.
    /// </summary>
    public bool Completed { get; init; }

    public DateTimeOffset? FinishedAt { get; init; }

    public int Sorted { get; init; }

    public int AlreadySorted { get; init; }

    public int Failed { get; init; }
}

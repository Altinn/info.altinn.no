using Infoportal.Cms.AlphabeticalSorting.Models;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.OperationStatus;

namespace Infoportal.Cms.AlphabeticalSorting.Services;

/// <summary>
/// Runs the sorting for the nightly job and the backoffice, one run at a time across all servers: Umbraco keeps
/// long-running operations in the database.
/// </summary>
public class SortingRunner
{
    public const string OperationType = "InfoportalAlphabeticalSorting";

    // Umbraco deletes operations after an hour, so there are never this many.
    private const int MaxOperations = 1000;

    private readonly IAlphabeticalSorter _sorter;
    private readonly ILongRunningOperationService _operations;
    private readonly ILogger<SortingRunner> _logger;

    public SortingRunner(
        IAlphabeticalSorter sorter,
        ILongRunningOperationService operations,
        ILogger<SortingRunner> logger)
    {
        _sorter = sorter;
        _operations = operations;
        _logger = logger;
    }

    /// <summary>
    /// Runs the sorting and waits for it. False when another run is in progress.
    /// </summary>
    public Task<bool> TryRunAsync(CancellationToken cancellationToken) =>
        TryRunAsync(runInBackground: false, cancellationToken);

    /// <summary>
    /// Starts the sorting without waiting for it. False when another run is in progress.
    /// </summary>
    public Task<bool> TryStartAsync() => TryRunAsync(runInBackground: true, CancellationToken.None);

    public async Task<SortingStatus> GetStatusAsync()
    {
        PagedModel<LongRunningOperation> operations =
            await _operations.GetByTypeAsync(OperationType, skip: 0, take: MaxOperations, statuses: []);
        ILookup<bool, LongRunningOperation> byRunning = operations.Items.ToLookup(IsRunning);
        LongRunningOperation? latestEnded = byRunning[false].LastOrDefault();
        return new SortingStatus
        {
            IsRunning = byRunning[true].Any(),
            LastRun = latestEnded is null ? null : await ResultOfAsync(latestEnded),
        };
    }

    private async Task<bool> TryRunAsync(bool runInBackground, CancellationToken cancellationToken)
    {
        // Task.Run, because Umbraco only starts renewing the operation's expiry once this returns a task.
        Attempt<Guid, LongRunningOperationEnqueueStatus> attempt = await _operations.RunAsync(
            OperationType,
            _ => Task.Run(() => SortAll(cancellationToken), CancellationToken.None),
            allowConcurrentExecution: false,
            runInBackground: runInBackground);
        return attempt.Success;
    }

    // Umbraco leaves an operation that throws as running until it expires, which would block the next run meanwhile.
    private SortingResult SortAll(CancellationToken cancellationToken)
    {
        try
        {
            return _sorter.SortAll(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Alphabetical sorting stopped before it finished");
            return new SortingResult { Completed = false, FinishedAt = DateTimeOffset.UtcNow };
        }
    }

    private static bool IsRunning(LongRunningOperation operation) =>
        operation.Status is LongRunningOperationStatus.Enqueued or LongRunningOperationStatus.Running;

    // An operation is failed or stale when its server stopped or lost the database during the run.
    private async Task<SortingResult?> ResultOfAsync(LongRunningOperation operation)
    {
        if (operation.Status != LongRunningOperationStatus.Success)
        {
            return new SortingResult { Completed = false };
        }

        return (await _operations.GetResultAsync<SortingResult>(operation.Id)).Result;
    }
}

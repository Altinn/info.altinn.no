using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.OperationStatus;

namespace Infoportal.Cms.Tests.AlphabeticalSorting;

/// <summary>
/// Keeps operations in memory, oldest first as Umbraco lists them, and runs each before it returns.
/// </summary>
internal sealed class FakeOperationService : ILongRunningOperationService
{
    private readonly List<LongRunningOperation> _operations = [];
    private readonly Dictionary<Guid, object?> _results = [];
    private readonly TaskCompletionSource _operationReturned = new();

    public bool? RanInBackground { get; private set; }

    /// <summary>
    /// Completes when the operation has returned its task, which is when Umbraco starts renewing its expiry.
    /// </summary>
    public Task OperationReturned => _operationReturned.Task;

    public void Add(LongRunningOperationStatus status, object? result = null) =>
        _results[AddOperation("InfoportalAlphabeticalSorting", status)] = result;

    public Task<Attempt<Guid, LongRunningOperationEnqueueStatus>> RunAsync(
        string type, Func<CancellationToken, Task> operation, bool allowConcurrentExecution, bool runInBackground) =>
        throw new NotSupportedException();

    public async Task<Attempt<Guid, LongRunningOperationEnqueueStatus>> RunAsync<T>(
        string type, Func<CancellationToken, Task<T>> operation, bool allowConcurrentExecution, bool runInBackground)
    {
        if (!allowConcurrentExecution && _operations.Any(o => o.Type == type && IsPending(o)))
        {
            return Attempt.FailWithStatus(LongRunningOperationEnqueueStatus.AlreadyRunning, Guid.Empty);
        }

        RanInBackground = runInBackground;
        Task<T> running = operation(CancellationToken.None);
        _operationReturned.SetResult();
        T result = await running;
        Guid id = AddOperation(type, LongRunningOperationStatus.Success);
        _results[id] = result;
        return Attempt.SucceedWithStatus(LongRunningOperationEnqueueStatus.Success, id);
    }

    public Task<LongRunningOperationStatus?> GetStatusAsync(Guid operationId) => throw new NotSupportedException();

    public Task<PagedModel<LongRunningOperation>> GetByTypeAsync(
        string type, int skip, int take, LongRunningOperationStatus[]? statuses)
    {
        // As in Umbraco: null means pending operations only, and an empty array means all.
        LongRunningOperation[] matches = _operations
            .Where(o => o.Type == type && (statuses is null ? IsPending(o) : statuses.Length == 0 || statuses.Contains(o.Status)))
            .ToArray();
        return Task.FromResult(new PagedModel<LongRunningOperation>(matches.Length, matches.Skip(skip).Take(take)));
    }

    // As in Umbraco, which throws for a stale operation.
    public Task<Attempt<TResult?, LongRunningOperationResultStatus>> GetResultAsync<TResult>(Guid operationId) =>
        _operations.Single(o => o.Id == operationId).Status == LongRunningOperationStatus.Success
            ? Task.FromResult(Attempt.SucceedWithStatus(LongRunningOperationResultStatus.Success, (TResult?)_results[operationId]))
            : throw new ArgumentOutOfRangeException(nameof(operationId));

    private Guid AddOperation(string type, LongRunningOperationStatus status)
    {
        var id = Guid.NewGuid();
        _operations.Add(new LongRunningOperation { Id = id, Type = type, Status = status });
        return id;
    }

    private static bool IsPending(LongRunningOperation operation) =>
        operation.Status is LongRunningOperationStatus.Enqueued or LongRunningOperationStatus.Running;
}

using Infoportal.Cms.AlphabeticalSorting.Models;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Umbraco.Cms.Core.Models;

namespace Infoportal.Cms.Tests.AlphabeticalSorting;

public class SortingRunnerTests
{
    private readonly FakeOperationService _operations = new();

    [Fact]
    public async Task A_run_is_shown_as_the_latest()
    {
        SortingRunner runner = Runner(new FakeSorter());

        Assert.True(await runner.TryStartAsync());

        SortingStatus status = await runner.GetStatusAsync();
        Assert.False(status.IsRunning);
        Assert.Equal(3, status.LastRun!.Sorted);
    }

    [Fact]
    public async Task Only_the_backoffice_run_is_in_the_background()
    {
        await Runner(new FakeSorter()).TryStartAsync();
        Assert.True(_operations.RanInBackground);

        var nightlyOperations = new FakeOperationService();
        await new SortingRunner(new FakeSorter(), nightlyOperations, NullLogger<SortingRunner>.Instance)
            .TryRunAsync(CancellationToken.None);
        Assert.False(nightlyOperations.RanInBackground);
    }

    // Otherwise a run longer than Umbraco's expiry goes stale, and another can start beside it.
    [Fact]
    public async Task The_operation_returns_its_task_before_the_sorting_is_done()
    {
        using var gate = new ManualResetEventSlim();
        SortingRunner runner = Runner(new FakeSorter
        {
            Sort = () =>
            {
                gate.Wait(TimeSpan.FromSeconds(30));
                return new SortingResult { Completed = true };
            },
        });

        Task<bool> run = Task.Run(runner.TryStartAsync);
        try
        {
            await _operations.OperationReturned.WaitAsync(TimeSpan.FromSeconds(5));
        }
        finally
        {
            gate.Set();
            await run;
        }
    }

    [Theory]
    [InlineData(LongRunningOperationStatus.Enqueued)]
    [InlineData(LongRunningOperationStatus.Running)]
    public async Task Neither_run_starts_while_another_is_in_progress(LongRunningOperationStatus status)
    {
        var sorter = new FakeSorter();
        SortingRunner runner = Runner(sorter);
        _operations.Add(status);

        Assert.False(await runner.TryStartAsync());
        Assert.False(await runner.TryRunAsync(CancellationToken.None));

        Assert.Equal(0, sorter.Runs);
        Assert.True((await runner.GetStatusAsync()).IsRunning);
    }

    [Fact]
    public async Task A_run_that_throws_ends_as_not_completed()
    {
        SortingRunner runner = Runner(new FakeSorter { Sort = () => throw new InvalidOperationException("no database") });

        Assert.True(await runner.TryStartAsync());

        SortingStatus status = await runner.GetStatusAsync();
        Assert.False(status.IsRunning);
        Assert.False(status.LastRun!.Completed);
    }

    [Theory]
    [InlineData(LongRunningOperationStatus.Stale)]
    [InlineData(LongRunningOperationStatus.Failed)]
    public async Task A_run_whose_server_stopped_is_shown_as_not_completed(LongRunningOperationStatus status)
    {
        _operations.Add(LongRunningOperationStatus.Success, new SortingResult { Completed = true });
        _operations.Add(status);

        SortingResult? lastRun = (await Runner(new FakeSorter()).GetStatusAsync()).LastRun;

        Assert.False(lastRun!.Completed);
    }

    [Fact]
    public async Task There_is_no_latest_run_before_the_first()
    {
        SortingStatus status = await Runner(new FakeSorter()).GetStatusAsync();

        Assert.False(status.IsRunning);
        Assert.Null(status.LastRun);
    }

    private SortingRunner Runner(IAlphabeticalSorter sorter) =>
        new(sorter, _operations, NullLogger<SortingRunner>.Instance);
}

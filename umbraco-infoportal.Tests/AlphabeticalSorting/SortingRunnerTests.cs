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

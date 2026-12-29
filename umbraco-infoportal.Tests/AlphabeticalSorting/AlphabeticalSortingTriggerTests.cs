using Infoportal.Cms.AlphabeticalSorting;
using Infoportal.Cms.AlphabeticalSorting.Controllers;
using Infoportal.Cms.AlphabeticalSorting.Jobs;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Web.Common.Authorization;

namespace Infoportal.Cms.Tests.AlphabeticalSorting;

// What starts the sorting: the nightly job, which the setting turns off, and the backoffice, which it does not.
public class AlphabeticalSortingTriggerTests
{
    private readonly FakeOperationService _operations = new();

    [Theory]
    [InlineData(true, 1)]
    [InlineData(false, 0)]
    public async Task The_nightly_job_runs_only_when_enabled(bool enabled, int expectedRuns)
    {
        var sorter = new FakeSorter();

        await Job(sorter, enabled).ExecuteAsync();

        Assert.Equal(expectedRuns, sorter.Runs);
    }

    [Fact]
    public async Task The_nightly_job_skips_a_database_that_cannot_sort()
    {
        var sorter = new FakeSorter { DatabaseSupported = false };

        await Job(sorter, enabled: true).ExecuteAsync();

        Assert.Equal(0, sorter.Runs);
    }

    [Fact]
    public async Task The_backoffice_starts_a_run()
    {
        var sorter = new FakeSorter();

        Assert.IsType<AcceptedResult>(await Controller(sorter).Start());

        Assert.Equal(1, sorter.Runs);
    }

    [Fact]
    public async Task The_backoffice_gets_a_conflict_while_a_run_is_in_progress()
    {
        _operations.Add(LongRunningOperationStatus.Running);

        Assert.Equal(409, StatusOf(await Controller(new FakeSorter()).Start()));
    }

    [Fact]
    public async Task The_backoffice_gets_an_error_when_the_database_cannot_sort()
    {
        var sorter = new FakeSorter { DatabaseSupported = false };

        Assert.Equal(400, StatusOf(await Controller(sorter).Start()));
        Assert.Equal(0, sorter.Runs);
    }

    [Fact]
    public void Only_administrators_reach_the_endpoints()
    {
        var authorize = (AuthorizeAttribute)Attribute.GetCustomAttribute(
            typeof(AlphabeticalSortingController), typeof(AuthorizeAttribute), inherit: false)!;

        Assert.Equal(AuthorizationPolicies.RequireAdminAccess, authorize.Policy);
    }

    private static int? StatusOf(IActionResult result) => Assert.IsType<ObjectResult>(result).StatusCode;

    private AlphabeticalSortingJob Job(IAlphabeticalSorter sorter, bool enabled) =>
        new(sorter, Runner(sorter), new FixedOptions(enabled), NullLogger<AlphabeticalSortingJob>.Instance);

    private AlphabeticalSortingController Controller(IAlphabeticalSorter sorter) =>
        new(sorter, Runner(sorter), new NoUser(), NullLogger<AlphabeticalSortingController>.Instance);

    private SortingRunner Runner(IAlphabeticalSorter sorter) =>
        new(sorter, _operations, NullLogger<SortingRunner>.Instance);

    private sealed class NoUser : IBackOfficeSecurityAccessor
    {
        public IBackOfficeSecurity? BackOfficeSecurity { get; set; }
    }

    private sealed class FixedOptions(bool enabled) : IOptionsMonitor<AlphabeticalSortingOptions>
    {
        public AlphabeticalSortingOptions CurrentValue { get; } = new() { Enabled = enabled };

        public AlphabeticalSortingOptions Get(string? name) => CurrentValue;

        public IDisposable? OnChange(Action<AlphabeticalSortingOptions, string?> listener) => null;
    }
}

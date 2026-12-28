using Infoportal.Cms.AlphabeticalSorting.Services;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Infrastructure.BackgroundJobs;

namespace Infoportal.Cms.AlphabeticalSorting.Jobs;

/// <summary>
/// Every night, puts the children of the nodes that <see cref="SortingRules"/> match back in alphabetical order, so
/// that nodes editors have added or renamed since are where readers and editors expect them.
/// </summary>
public class AlphabeticalSortingJob : IDistributedBackgroundJob
{
    private readonly IAlphabeticalSorter _sorter;
    private readonly SortingRunner _runner;
    private readonly IOptionsMonitor<AlphabeticalSortingOptions> _options;
    private readonly ILogger<AlphabeticalSortingJob> _logger;

    public AlphabeticalSortingJob(
        IAlphabeticalSorter sorter,
        SortingRunner runner,
        IOptionsMonitor<AlphabeticalSortingOptions> options,
        ILogger<AlphabeticalSortingJob> logger)
    {
        _sorter = sorter;
        _runner = runner;
        _options = options;
        _logger = logger;
    }

    public string Name => "InfoportalAlphabeticalSorting";

    public TimeSpan Period => TimeSpan.FromDays(1);

    // Clock boundaries count from a UTC origin, so the job runs just after midnight UTC: 01:00 or 02:00 in Norway.
    public bool AlignToClock => true;

    public Task ExecuteAsync() => ExecuteAsync(CancellationToken.None);

    public async Task ExecuteAsync(CancellationToken cancellationToken)
    {
        if (!_options.CurrentValue.Enabled)
        {
            return;
        }

        if (!_sorter.CanSort())
        {
            _logger.LogInformation("Alphabetical sorting skipped: it needs SQL Server, which can order names in Norwegian");
            return;
        }

        if (!await _runner.TryRunAsync(cancellationToken))
        {
            _logger.LogInformation("Nightly alphabetical sorting skipped: a manual run is in progress");
        }
    }
}

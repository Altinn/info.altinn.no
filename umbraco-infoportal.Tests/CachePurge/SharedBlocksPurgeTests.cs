using Infoportal.Cms.CachePurge;
using Infoportal.Cms.CachePurge.Jobs;
using Infoportal.Cms.CachePurge.NotificationHandlers;
using Infoportal.Cms.CachePurge.Services;
using Infoportal.Cms.Hosting.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;

namespace Infoportal.Cms.Tests.CachePurge;

/// <summary>
/// Changes a block, which has no URL and no rule here, so any of these changes that isn't skipped purges the whole site.
/// </summary>
public class SharedBlocksPurgeTests
{
    private const string InSharedBlocks = "-1,1158,1200,1300";
    private const string Elsewhere = "-1,1100,1300";
    private const string InRecycleBin = "-1,-20,1300";

    private readonly GradualCachePurge _gradualPurge;
    private readonly SharedBlocks _sharedBlocks = SharedBlocksTests.Create("-1,1158");
    private readonly CachePurgeDispatcher _dispatcher;

    public SharedBlocksPurgeTests()
    {
        IServiceProvider services = new ServiceCollection()
            .AddLogging()
            .AddOptions()
            .BuildServiceProvider();
        IOptionsMonitor<CloudflareOptions> options = services.GetRequiredService<IOptionsMonitor<CloudflareOptions>>();
        var environment = new EnvironmentResolver(new ConfigurationBuilder().Build());
        var urls = new ContentUrlResolver(null!, options, environment, NullLogger<ContentUrlResolver>.Instance);
        var resolver = new AffectedUrlResolver(
            urls, null!, new ContentChangeTracker(), NullLogger<AffectedUrlResolver>.Instance);
        var scopes = services.GetRequiredService<IServiceScopeFactory>();
        _gradualPurge = new GradualCachePurge(scopes, options, TimeProvider.System, NullLogger<GradualCachePurge>.Instance);
        _dispatcher = new CachePurgeDispatcher(
            resolver, new OneStepPlanner(), _gradualPurge, _sharedBlocks, environment, options, scopes,
            NullLogger<CachePurgeDispatcher>.Instance);
    }

    [Theory]
    [InlineData(CachePurgeReason.Publish)]
    [InlineData(CachePurgeReason.Sort)]
    public void Changing_a_shared_block_purges_nothing(CachePurgeReason reason)
    {
        _dispatcher.Dispatch([Block(InSharedBlocks)], reason);
        AssertPurgesNothing();

        _dispatcher.Dispatch([Block(InSharedBlocks), Block(Elsewhere)], reason);
        AssertPurgesEverything();
    }

    [Theory]
    [InlineData("-1,1158,1201,1300", InSharedBlocks)]
    [InlineData(InRecycleBin, InSharedBlocks)]
    public void Moving_a_block_within_or_restoring_it_to_shared_blocks_purges_nothing(string from, string to)
    {
        new CachePurgeOnMoveHandler(_dispatcher, _sharedBlocks).Handle(Moved(from, to));
        AssertPurgesNothing();
    }

    [Theory]
    [InlineData(InSharedBlocks, Elsewhere)]
    [InlineData(Elsewhere, InSharedBlocks)]
    public void Moving_a_block_in_or_out_of_shared_blocks_purges_everything(string from, string to)
    {
        new CachePurgeOnMoveHandler(_dispatcher, _sharedBlocks).Handle(Moved(from, to));
        AssertPurgesEverything();
    }

    private static Content Block(string path) => SharedBlocksTests.CreateContent("contentBlock", path);

    private static ContentMovedNotification Moved(string from, string to) =>
        new(new MoveEventInfo<IContent>(Block(to), from, (Guid?)null), new EventMessages());

    private void AssertPurgesNothing() => Assert.False(_gradualPurge.Status.IsRunning);

    private void AssertPurgesEverything() => Assert.True(_gradualPurge.Status.IsRunning);
}

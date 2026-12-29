using Infoportal.Cms.CachePurge;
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
/// Changes a block, which has no URL and no rule here, so any change that isn't skipped purges everything.
/// </summary>
public class SharedBlocksPurgeTests
{
    private const string InSharedBlocks = "-1,1158,1200,1300";
    private const string Elsewhere = "-1,1100,1300";
    private const string InRecycleBin = "-1,-20,1300";

    private readonly FakeCloudflare _cloudflare = new();
    private readonly SharedBlocks _sharedBlocks = SharedBlocksTests.Create("-1,1158");
    private readonly CachePurgeDispatcher _dispatcher;

    public SharedBlocksPurgeTests()
    {
        IServiceProvider services = new ServiceCollection()
            .AddLogging()
            .AddOptions()
            .AddSingleton<ICloudflareCachePurgeService>(_cloudflare)
            .BuildServiceProvider();
        IOptionsMonitor<CloudflareOptions> options = services.GetRequiredService<IOptionsMonitor<CloudflareOptions>>();
        var environment = new EnvironmentResolver(new ConfigurationBuilder().Build());
        var urls = new ContentUrlResolver(null!, options, environment, NullLogger<ContentUrlResolver>.Instance);
        var resolver = new AffectedUrlResolver(
            urls, null!, new ContentChangeTracker(), options, NullLogger<AffectedUrlResolver>.Instance);
        _dispatcher = new CachePurgeDispatcher(
            resolver, _sharedBlocks, environment, options,
            services.GetRequiredService<IServiceScopeFactory>(), NullLogger<CachePurgeDispatcher>.Instance);
    }

    [Theory]
    [InlineData(CachePurgeReason.Publish)]
    [InlineData(CachePurgeReason.Unpublish)]
    [InlineData(CachePurgeReason.Sort)]
    public async Task Changing_a_shared_block_purges_nothing(CachePurgeReason reason)
    {
        _dispatcher.Dispatch([Block(InSharedBlocks)], reason);
        await AssertPurgesNothing();

        _dispatcher.Dispatch([Block(InSharedBlocks), Block(Elsewhere)], reason);
        await AssertPurgesEverything();
    }

    [Fact]
    public async Task Deleting_a_shared_block_purges_nothing()
    {
        var handler = new CachePurgeOnTrashHandler(_dispatcher, _sharedBlocks);

        handler.Handle(Trashed(InSharedBlocks));
        await AssertPurgesNothing();

        handler.Handle(Trashed(Elsewhere));
        await AssertPurgesEverything();
    }

    [Theory]
    [InlineData("-1,1158,1201,1300", InSharedBlocks)]
    [InlineData(InRecycleBin, InSharedBlocks)]
    public async Task Moving_a_block_within_or_restoring_it_to_shared_blocks_purges_nothing(string from, string to)
    {
        new CachePurgeOnMoveHandler(_dispatcher, _sharedBlocks).Handle(Moved(from, to));
        await AssertPurgesNothing();
    }

    [Theory]
    [InlineData(InSharedBlocks, Elsewhere)]
    [InlineData(Elsewhere, InSharedBlocks)]
    public async Task Moving_a_block_in_or_out_of_shared_blocks_purges_everything(string from, string to)
    {
        new CachePurgeOnMoveHandler(_dispatcher, _sharedBlocks).Handle(Moved(from, to));
        await AssertPurgesEverything();
    }

    private static Content Block(string path) => SharedBlocksTests.CreateContent("contentBlock", path);

    private static ContentMovedToRecycleBinNotification Trashed(string from) =>
        new(new MoveToRecycleBinEventInfo<IContent>(Block(InRecycleBin), from), new EventMessages());

    private static ContentMovedNotification Moved(string from, string to) =>
        new(new MoveEventInfo<IContent>(Block(to), from, (Guid?)null), new EventMessages());

    // The dispatcher purges in the background, so a purge that shouldn't happen gets a moment to show up.
    private async Task AssertPurgesNothing()
    {
        await Task.Delay(TimeSpan.FromMilliseconds(200));
        Assert.False(_cloudflare.PurgedEverything.IsCompleted);
    }

    private Task AssertPurgesEverything() => _cloudflare.PurgedEverything.WaitAsync(TimeSpan.FromSeconds(10));

    private sealed class FakeCloudflare : ICloudflareCachePurgeService
    {
        private readonly TaskCompletionSource _purgedEverything = new();

        public Task PurgedEverything => _purgedEverything.Task;

        public Task PurgeUrlsAsync(IEnumerable<string> absoluteUrls, CancellationToken ct = default) => Task.CompletedTask;

        public Task PurgePrefixesAsync(IEnumerable<string> prefixes, CancellationToken ct = default) => Task.CompletedTask;

        public Task PurgeEverythingAsync(CancellationToken ct = default)
        {
            _purgedEverything.TrySetResult();
            return Task.CompletedTask;
        }
    }
}

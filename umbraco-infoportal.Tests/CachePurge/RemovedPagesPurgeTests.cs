using System.Reflection;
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
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.CachePurge;

/// <summary>
/// The page /a/, which / lists, and the page /a/b/ below it, which /list/ lists. As in Umbraco, the two pages have no
/// addresses once the change is made.
/// </summary>
public class RemovedPagesPurgeTests
{
    private const string Site = "https://site.example";
    private const int ParentId = 1100;
    private const int ListId = 1200;

    private static readonly string[] AllAffected =
    [
        "/a/", "/nn/a-nn/", "/en/a/", "/", "/nn/", "/en/",
        "/a/b/", "/nn/a-nn/b-nn/", "/en/a/b/", "/list/", "/nn/list/", "/en/list/",
    ];

    private readonly FakeCloudflare _cloudflare = new();
    private readonly LiveSite _site;
    private readonly CachePurgeDispatcher _dispatcher;
    private readonly SharedBlocks _sharedBlocks = SharedBlocksTests.Create("-1,1158");
    private readonly CachePurgeBeforeRemovalHandler _before;
    private readonly Content _page = Page(1, "-1,1100,1", "nb", "nn");

    public RemovedPagesPurgeTests()
    {
        IServiceProvider services = new ServiceCollection()
            .AddLogging()
            .Configure<CloudflareOptions>(options => options.SiteBaseUrls = new() { ["local"] = Site })
            .AddSingleton<ICloudflareCachePurgeService>(_cloudflare)
            .BuildServiceProvider();
        IOptionsMonitor<CloudflareOptions> options = services.GetRequiredService<IOptionsMonitor<CloudflareOptions>>();
        var environment = new EnvironmentResolver(new ConfigurationBuilder()
            .AddInMemoryCollection([new("Umbraco:CMS:Security:BackOfficeHost", "http://cms.local.altinn.localhost:43450")])
            .Build());
        _site = new LiveSite(options, environment);
        IContentService contentService = DispatchProxy.Create<IContentService, Tree>();
        ((Tree)(object)contentService).Parent = Page(ParentId, "-1,1100", "nb", "nn", "en");
        ((Tree)(object)contentService).List = Page(ListId, "-1,1200", "nb", "nn", "en");
        Content pageBelow = Page(2, "-1,1100,1,2", "nb", "nn");
        // A parent is the simplest way to be listed.
        pageBelow.ParentId = ListId;
        ((Tree)(object)contentService).PageBelow = pageBelow;
        _page.ParentId = ParentId;
        var resolver = new AffectedUrlResolver(
            _site, contentService, new ContentChangeTracker(), options, NullLogger<AffectedUrlResolver>.Instance);
        _dispatcher = new CachePurgeDispatcher(
            resolver, _sharedBlocks, environment, options,
            services.GetRequiredService<IServiceScopeFactory>(), NullLogger<CachePurgeDispatcher>.Instance);
        _before = new CachePurgeBeforeRemovalHandler(
            new RemovedUrls(_site, resolver, contentService, _sharedBlocks, options, NullLogger<RemovedUrls>.Instance));
    }

    [Fact]
    public async Task Deleting_a_page_purges_it_and_the_pages_below_it()
    {
        var target = new MoveToRecycleBinEventInfo<IContent>(_page, _page.Path);
        var before = new ContentMovingToRecycleBinNotification(target, new EventMessages());
        _before.Handle(before);
        _site.Remove("nb", "nn");
        _page.ParentId = -20;

        new CachePurgeOnTrashHandler(_dispatcher, _sharedBlocks)
            .Handle(new ContentMovedToRecycleBinNotification(target, new EventMessages()) { State = before.State });

        await AssertPurged(AllAffected);
    }

    [Fact]
    public async Task Unpublishing_a_page_purges_it_and_the_pages_below_it()
    {
        // Umbraco has already taken the languages off the page when it asks.
        _page.PublishCultureInfos = new ContentCultureInfosCollection();
        var before = new ContentUnpublishingNotification(_page, new EventMessages());
        _before.Handle(before);
        _site.Remove("nb", "nn");

        new CachePurgeOnUnpublishHandler(_dispatcher)
            .Handle(new ContentUnpublishedNotification(_page, new EventMessages()) { State = before.State });

        await AssertPurged(AllAffected);
    }

    [Fact]
    public async Task Unpublishing_a_language_purges_the_pages_that_had_it_and_the_pages_that_list_them()
    {
        _page.PublishCultureInfos = Cultures("nb");
        var before = new ContentPublishingNotification(_page, new EventMessages());
        _before.Handle(before);
        _site.Remove("nn");

        new CachePurgeOnPublishHandler(_dispatcher)
            .Handle(new ContentPublishedNotification(_page, new EventMessages()) { State = before.State });

        await AssertPurged([.. AllAffected, "/nn/a/"]);
    }

    [Fact]
    public void Unpublishing_a_language_leaves_the_pages_below_that_do_not_have_it()
    {
        _site.PageBelowLacksNynorsk = true;
        _page.PublishCultureInfos = Cultures("nb");
        var before = new ContentPublishingNotification(_page, new EventMessages());
        _before.Handle(before);

        Assert.DoesNotContain(RemovedUrls.From(before), url => url.EndsWith("/b/") || url.EndsWith("/list/"));
    }

    [Fact]
    public void Publishing_a_page_and_removing_a_shared_block_take_no_addresses_away()
    {
        var publishing = new ContentPublishingNotification(_page, new EventMessages());
        _before.Handle(publishing);
        var unpublishing = new ContentUnpublishingNotification(Page(1, "-1,1158,1", "nb"), new EventMessages());
        _before.Handle(unpublishing);

        Assert.Empty(RemovedUrls.From(publishing));
        Assert.Empty(RemovedUrls.From(unpublishing));
    }

    [Fact]
    public void A_failed_lookup_does_not_stop_the_change()
    {
        _site.Fails = true;
        var before = new ContentUnpublishingNotification(_page, new EventMessages());

        _before.Handle(before);

        Assert.Empty(RemovedUrls.From(before));
    }

    private async Task AssertPurged(string[] paths)
    {
        string[] purged = await _cloudflare.PurgedUrls.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(paths.Select(path => Site + path).Order(), purged.Order());
    }

    private static Content Page(int id, string path, params string[] cultures)
    {
        var type = new ContentType(new DefaultShortStringHelper(new DefaultShortStringHelperConfig()), -1)
        {
            Alias = "articlePage",
            Variations = ContentVariation.Culture,
        };
        return new Content("Test", -1, type) { Id = id, Path = path, PublishCultureInfos = Cultures(cultures) };
    }

    private static ContentCultureInfosCollection Cultures(params string[] cultures)
    {
        var infos = new ContentCultureInfosCollection();
        foreach (string culture in cultures) infos.AddOrUpdate(culture, "Test", DateTime.UtcNow);
        return infos;
    }

    private sealed class LiveSite(IOptionsMonitor<CloudflareOptions> options, EnvironmentResolver environment)
        : ContentUrlResolver(null!, options, environment, NullLogger<ContentUrlResolver>.Instance)
    {
        private readonly HashSet<string> _live = ["nb", "nn"];

        public bool Fails { get; set; }

        public bool PageBelowLacksNynorsk { get; set; }

        public void Remove(params string[] cultures) => _live.ExceptWith(cultures);

        public override IReadOnlyCollection<string> GetLiveCultures(IContent content) =>
            Fails ? throw new InvalidOperationException() : _live.ToArray();

        public override string? GetContentUrl(IContent content, string culture) => (content.Id, _live.Contains(culture), culture) switch
        {
            (ParentId, _, "nb") => Site + "/",
            (ParentId, _, _) => $"{Site}/{culture}/",
            (ListId, _, "nb") => Site + "/list/",
            (ListId, _, _) => $"{Site}/{culture}/list/",
            (1, true, "nb") => Site + "/a/",
            (1, true, "nn") => Site + "/nn/a-nn/",
            (2, true, "nb") => Site + "/a/b/",
            (2, true, "nn") when !PageBelowLacksNynorsk => Site + "/nn/a-nn/b-nn/",
            _ => null,
        };
    }

    // Answers only the lookups of the pages that list others and of the pages below.
    public class Tree : DispatchProxy
    {
        public IContent? Parent { get; set; }

        public IContent? List { get; set; }

        public IContent? PageBelow { get; set; }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (targetMethod?.Name == "GetById" && args is [ParentId]) return Parent;
            if (targetMethod?.Name == "GetById" && args is [ListId]) return List;
            if (targetMethod?.Name != "GetPagedDescendants") throw new NotSupportedException(targetMethod?.Name);

            args![3] = 1L;
            return new[] { PageBelow! };
        }
    }
}

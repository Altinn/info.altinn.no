using System.Reflection;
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
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.Changes;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.CachePurge;

/// <summary>
/// The page /a/, which / lists, and the page /a/b/ below it, which /list/ lists. As in Umbraco, the two pages have no
/// addresses while they are off the site.
/// </summary>
public class RemovedAndReturnedPagesPurgeTests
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
    private readonly Tree _tree;
    private readonly GradualCachePurge _gradualPurge;
    private readonly CachePurgeDispatcher _dispatcher;
    private readonly SharedBlocks _sharedBlocks = SharedBlocksTests.Create("-1,1158");
    private readonly RemovedUrls _removedUrls;
    private readonly CachePurgeOnPublishHandler _publish;
    private readonly CachePurgeBeforeRemovalHandler _before;
    private readonly Content _page = Page(1, "-1,1100,1", "nb", "nn");

    public RemovedAndReturnedPagesPurgeTests()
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
        _tree = (Tree)(object)contentService;
        _tree.Pages[ParentId] = Page(ParentId, "-1,1100", "nb", "nn", "en");
        _tree.Pages[ListId] = Page(ListId, "-1,1200", "nb", "nn", "en");
        Content pageBelow = Page(2, "-1,1100,1,2", "nb", "nn");
        // A parent is the simplest way to be listed.
        pageBelow.ParentId = ListId;
        _tree.Below[_page.Id] = [pageBelow];
        _page.ParentId = ParentId;
        var resolver = new AffectedUrlResolver(
            _site, contentService, new ContentChangeTracker(), NullLogger<AffectedUrlResolver>.Instance);
        var scopes = services.GetRequiredService<IServiceScopeFactory>();
        _gradualPurge = new GradualCachePurge(scopes, options, TimeProvider.System, NullLogger<GradualCachePurge>.Instance);
        _dispatcher = new CachePurgeDispatcher(
            resolver, new OneStepPlanner(), _gradualPurge, _sharedBlocks, environment, options, scopes,
            NullLogger<CachePurgeDispatcher>.Instance);
        _removedUrls = new RemovedUrls(
            _site, resolver, _sharedBlocks, options, NullLogger<RemovedUrls>.Instance);
        _publish = new CachePurgeOnPublishHandler(
            _dispatcher, new ReturnedUrls(_site, resolver, new PendingReturns(), _sharedBlocks, options, NullLogger<ReturnedUrls>.Instance));
        _before = new CachePurgeBeforeRemovalHandler(_removedUrls);
    }

    [Fact]
    public async Task Deleting_a_page_purges_it_and_the_pages_below_it()
    {
        var target = new MoveToRecycleBinEventInfo<IContent>(_page, _page.Path);
        var before = new ContentMovingToRecycleBinNotification(target, new EventMessages());
        _before.Handle(before);
        _site.Remove("nb", "nn");
        _page.ParentId = -20;

        new CachePurgeOnTrashHandler(_dispatcher)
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
        var handler = new CachePurgeOnUnpublishHandler(_dispatcher, _removedUrls, new PendingUnpublishes());
        handler.Handle(new ContentUnpublishedNotification(_page, new EventMessages()) { State = before.State });
        await Task.Delay(TimeSpan.FromMilliseconds(200));
        Assert.False(_cloudflare.PurgedUrls.IsCompleted, "Umbraco still serves the page");

        _site.Remove("nb", "nn");
        handler.Handle(new ContentTreeChangeNotification(_page, TreeChangeTypes.RefreshBranch, new EventMessages()));

        await AssertPurged(AllAffected);
    }

    [Fact]
    public async Task Unpublishing_a_language_purges_the_pages_that_had_it_and_the_pages_that_list_them()
    {
        _page.PublishCultureInfos = Cultures("nb");
        var before = new ContentPublishingNotification(_page, new EventMessages());
        _before.Handle(before);
        _site.Remove("nn");

        _publish.Handle(new ContentPublishedNotification(_page, new EventMessages()) { State = before.State });

        await AssertPurged([.. AllAffected, "/nn/a/"]);
    }

    [Fact]
    public void Unpublishing_a_language_leaves_the_pages_below_that_do_not_have_it()
    {
        _site.PageBelowLacksNynorsk = true;
        _page.PublishCultureInfos = Cultures("nb");
        var before = new ContentPublishingNotification(_page, new EventMessages());
        _before.Handle(before);

        Assert.DoesNotContain(RemovedUrls.From(before).Urls, url => url.EndsWith("/b/"));
        Assert.DoesNotContain(RemovedUrls.From(before).Listings, url => url.EndsWith("/list/"));
    }

    [Fact]
    public void Removing_a_help_page_purges_the_help_pages_that_have_it_in_their_menu()
    {
        Content page = Page(1, "-1,1100,1", "helpPage", ["nb"]);
        page.ParentId = ParentId;
        _tree.Pages[ParentId] = Page(ParentId, "-1,1100", "helpStartPage", ["nb"]);
        _tree.Below[ParentId] = [page, Page(5000, "-1,1100,5000", "nb")];
        var before = new ContentUnpublishingNotification(page, new EventMessages());

        _before.Handle(before);

        Assert.Contains(Site + "/5000/", RemovedUrls.From(before).Listings);
    }

    [Fact]
    public async Task Deleting_a_help_page_purges_it_at_once_and_the_many_other_help_pages_a_batch_at_a_time()
    {
        Content page = Page(1, "-1,1100,1", "helpPage", ["nb"]);
        page.ParentId = ParentId;
        _tree.Pages[ParentId] = Page(ParentId, "-1,1100", "helpStartPage", ["nb"]);
        _tree.Below.Clear();
        _tree.Below[ParentId] = [page, .. Enumerable.Range(5000, 200).Select(id => Page(id, $"-1,1100,{id}", "nb"))];
        var target = new MoveToRecycleBinEventInfo<IContent>(page, page.Path);
        var before = new ContentMovingToRecycleBinNotification(target, new EventMessages());

        _before.Handle(before);
        _site.Remove("nb", "nn");
        page.ParentId = -20;
        new CachePurgeOnTrashHandler(_dispatcher)
            .Handle(new ContentMovedToRecycleBinNotification(target, new EventMessages()) { State = before.State });

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/"]);
        Assert.Equal(5, _gradualPurge.Status.TotalSteps);
    }

    [Fact]
    public async Task Deleting_a_page_for_good_purges_what_Umbraco_still_has_in_memory()
    {
        var handler = new CachePurgeOnUnpublishHandler(_dispatcher, _removedUrls, new PendingUnpublishes());

        _tree.Below.Clear();
        handler.Handle(new ContentUnpublishedNotification(_page, new EventMessages()));
        _site.Remove("nb", "nn");
        handler.Handle(new ContentTreeChangeNotification(_page, TreeChangeTypes.Remove, new EventMessages()));

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/", "/", "/nn/", "/en/"]);
    }

    [Fact]
    public async Task Removing_a_page_without_a_rule_purges_only_its_addresses()
    {
        Content page = Page(1, "-1,1100,1", "sectionPage", ["nb"]);
        var handler = new CachePurgeOnUnpublishHandler(_dispatcher, _removedUrls, new PendingUnpublishes());

        handler.Handle(new ContentUnpublishedNotification(page, new EventMessages()));
        _site.Remove("nb", "nn");
        handler.Handle(new ContentTreeChangeNotification(page, TreeChangeTypes.RefreshBranch, new EventMessages()));

        Assert.False(AffectedUrlResolver.Rules.ContainsKey("sectionPage"));
        Assert.Contains(Site + "/a/", await _cloudflare.PurgedUrls.WaitAsync(TimeSpan.FromSeconds(10)));
    }

    [Theory]
    [InlineData(CachePurgeReason.Unpublish)]
    [InlineData(CachePurgeReason.Trash)]
    public async Task Removing_a_page_with_no_known_address_purges_nothing(CachePurgeReason reason)
    {
        _site.Remove("nb", "nn");

        _dispatcher.Dispatch([Page(1, "-1,1100,1", "sectionPage", ["nb"])], reason);

        await Task.Delay(TimeSpan.FromMilliseconds(200));
        Assert.False(_gradualPurge.Status.IsRunning || _cloudflare.PurgedUrls.IsCompleted);
    }

    [Fact]
    public async Task Deleting_a_large_section_purges_all_of_it_at_once_by_prefix()
    {
        _tree.Below[_page.Id] = Enumerable.Range(5000, 500).Select(id => Page(id, $"-1,1100,1,{id}", "nb")).ToArray();
        var target = new MoveToRecycleBinEventInfo<IContent>(_page, _page.Path);
        var before = new ContentMovingToRecycleBinNotification(target, new EventMessages());

        _before.Handle(before);
        new CachePurgeOnTrashHandler(_dispatcher)
            .Handle(new ContentMovedToRecycleBinNotification(target, new EventMessages()) { State = before.State });

        string[] prefixes = await _cloudflare.PurgedPrefixes.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(
            ["site.example/a/", "site.example/nn/a-nn/", "site.example/nn/a/", "site.example/en/a/"],
            prefixes.Where(prefix => !prefix.Contains("/sok/") && !prefix.Contains("/search/")));
        Assert.InRange((await _cloudflare.PurgedUrls).Length, 151, 160);
        Assert.False(_gradualPurge.Status.IsRunning);
    }

    [Fact]
    public void Unpublishing_a_language_in_a_large_section_leaves_the_other_languages()
    {
        _tree.Below[_page.Id] = Enumerable.Range(5000, 500).Select(id => Page(id, $"-1,1100,1,{id}", "nb", "nn")).ToArray();
        _page.PublishCultureInfos = Cultures("nb");
        var before = new ContentPublishingNotification(_page, new EventMessages());

        _before.Handle(before);

        Assert.Equal(["site.example/nn/a-nn/"], RemovedUrls.From(before).Prefixes);

        // The other languages have the removed one in their language menu.
        _publish.Handle(new ContentPublishedNotification(_page, new EventMessages()) { State = before.State });
        Assert.Equal(1, _gradualPurge.Status.TotalSteps);
    }

    [Fact]
    public async Task Moving_a_page_purges_its_old_addresses_at_once_and_then_the_whole_site()
    {
        var before = new ContentMovingNotification(
            new MoveEventInfo<IContent>(_page, _page.Path, ListId, null), new EventMessages());
        _before.Handle(before);
        _site.Remove("nb", "nn");

        new CachePurgeOnMoveHandler(_dispatcher, _sharedBlocks).Handle(
            new ContentMovedNotification(new MoveEventInfo<IContent>(_page, _page.Path, ListId, null), new EventMessages())
            {
                State = before.State,
            });

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/"]);
        Assert.Equal(
            ["site.example/a/", "site.example/nn/a-nn/", "site.example/nn/a/", "site.example/en/a/"],
            await _cloudflare.PurgedPrefixes);
        Assert.True(_gradualPurge.Status.IsRunning);
    }

    [Fact]
    public async Task Renaming_a_page_that_many_pages_show_purges_it_at_once_and_the_others_a_batch_at_a_time()
    {
        Content page = Page(1, "-1,1100,1", "helpPage", ["nb"]);
        page.ParentId = ParentId;
        _tree.Pages[ParentId] = Page(ParentId, "-1,1100", "helpStartPage", ["nb"]);
        _tree.Below[ParentId] = [page, .. Enumerable.Range(5000, 200).Select(id => Page(id, $"-1,1100,{id}", "nb"))];
        page.Name = "Renamed";
        page.ResetDirtyProperties(rememberDirty: true);

        _dispatcher.Dispatch([page], CachePurgeReason.Publish);

        await AssertPurged(["/a/", "/nn/a/", "/en/a/"]);
        // 200 pages and the help start page, with three addresses each, in batches of 150.
        Assert.Equal(5, _gradualPurge.Status.TotalSteps);
    }

    [Fact]
    public void Unpublishing_a_language_finds_the_only_page_that_had_it_among_many()
    {
        _tree.Below[_page.Id] = Enumerable.Range(5000, 450)
            .Select(id => Page(id, $"-1,1100,1,{id}", id == 5449 ? ["nb", "nn"] : ["nb"]))
            .ToArray();
        _page.PublishCultureInfos = Cultures("nb");
        var before = new ContentPublishingNotification(_page, new EventMessages());

        _before.Handle(before);

        Assert.Contains(Site + "/nn/5449/", RemovedUrls.From(before).Urls);
        Assert.DoesNotContain(Site + "/5448/", RemovedUrls.From(before).Urls);
    }

    [Fact]
    public void Publishing_a_page_and_removing_a_shared_block_take_no_addresses_away()
    {
        var publishing = new ContentPublishingNotification(_page, new EventMessages());
        _before.Handle(publishing);
        Content block = Page(1, "-1,1158,1", "nb");
        var unpublishing = new ContentUnpublishingNotification(block, new EventMessages());
        _before.Handle(unpublishing);
        var trashing = new ContentMovingToRecycleBinNotification(
            new MoveToRecycleBinEventInfo<IContent>(block, block.Path), new EventMessages());
        _before.Handle(trashing);

        Assert.Empty(RemovedUrls.From(publishing).Urls);
        Assert.Empty(RemovedUrls.From(unpublishing).Urls);
        Assert.Empty(RemovedUrls.From(trashing).Urls);
    }

    [Fact]
    public async Task Publishing_a_page_again_purges_the_pages_that_list_it_and_the_pages_below_it()
    {
        _site.Remove("nb", "nn");

        Publish([_page], "nb", "nn");

        await AssertPurged(AllAffected);
    }

    [Fact]
    public async Task Publishing_a_language_again_leaves_the_pages_below_that_do_not_have_it()
    {
        _site.PageBelowLacksNynorsk = true;
        _site.Remove("nn");

        Publish([_page], "nn");

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/", "/", "/nn/", "/en/"]);
    }

    [Fact]
    public async Task Publishing_a_page_that_is_on_the_site_purges_only_its_addresses()
    {
        Publish([_page]);

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/"]);
    }

    [Fact]
    public async Task Publishing_an_invariant_page_again_purges_the_pages_that_list_it()
    {
        Content page = Page(1, "-1,1100,1", "articlePage", [], ContentVariation.Nothing);
        page.ParentId = ParentId;
        _tree.Below.Clear();
        _site.Remove("nb", "nn");

        Publish([page]);

        await AssertPurged(["/", "/nn/", "/en/"]);
    }

    [Fact]
    public async Task Publishing_a_help_page_again_purges_the_help_pages_that_have_it_in_their_menu()
    {
        Content page = Page(1, "-1,1100,1", "helpPage", ["nb"]);
        page.ParentId = ParentId;
        _tree.Pages[ParentId] = Page(ParentId, "-1,1100", "helpStartPage", ["nb"]);
        _tree.Below.Clear();
        _tree.Below[ParentId] = [page, Page(5000, "-1,1100,5000", "nb")];
        _site.Remove("nb");

        Publish([page], "nb");

        Assert.Contains(Site + "/5000/", await _cloudflare.PurgedUrls.WaitAsync(TimeSpan.FromSeconds(10)));
    }

    [Fact]
    public async Task Publishing_a_large_section_again_purges_the_page_at_once_and_the_rest_step_by_step()
    {
        _tree.Below[_page.Id] = Enumerable.Range(5000, 500).Select(id => Page(id, $"-1,1100,1,{id}", "nb")).ToArray();
        _page.ParentId = -1;
        _site.Remove("nb", "nn");

        Publish([_page], "nb", "nn");

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/"]);
        // The page's own addresses count towards the threshold, so one batch, and then the section in one step.
        Assert.Equal(2, _gradualPurge.Status.TotalSteps);
    }

    [Fact]
    public void Publishing_a_page_again_with_the_pages_below_it_looks_below_the_topmost_page_only()
    {
        _site.Remove("nb", "nn");

        Publish([_page, _tree.Below[_page.Id][0]], "nb", "nn");

        Assert.Equal([_page.Id], _tree.LookedBelow);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Publishing_help_pages_again_reads_the_help_section_once(bool withPageAbove)
    {
        Content section = Page(1, "-1,1100,1", "helpPage", ["nb"]);
        section.ParentId = ParentId;
        _tree.Pages[ParentId] = Page(ParentId, "-1,1100", "helpStartPage", ["nb"]);
        _tree.Pages[section.Id] = section;
        IContent[] below = Enumerable.Range(5000, 100).Select(id => HelpPageBelow(id, section)).ToArray();
        _tree.Below[section.Id] = below;
        _tree.Below[ParentId] = [section, .. below];
        _site.Remove("nb", "nn");

        Publish(withPageAbove ? [section, .. below] : below, "nb");

        Assert.Single(_tree.LookedBelow, id => id == ParentId);
    }

    [Fact]
    public void Publishing_a_page_below_in_another_language_looks_below_it_too()
    {
        IContent below = _tree.Below[_page.Id][0];
        _page.PublishCultureInfos = Cultures("nb");
        below.PublishCultureInfos = Cultures("nn");
        _site.Remove("nb", "nn");

        Publish([_page, below], "nb", "nn");

        Assert.Equal([_page.Id, below.Id], _tree.LookedBelow);
    }

    [Fact]
    public async Task A_failed_lookup_of_the_pages_below_does_not_stop_the_purge_of_the_published_page()
    {
        _tree.FailsBelow = true;
        _site.Remove("nb", "nn");

        Publish([_page], "nb", "nn");

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/", "/", "/nn/", "/en/"]);
    }

    [Fact]
    public async Task A_failed_lookup_of_what_is_on_the_site_does_not_stop_the_publish()
    {
        _site.Fails = true;

        Publish([_page]);

        await AssertPurged(["/a/", "/nn/a-nn/", "/en/a/"]);
    }

    [Fact]
    public async Task Publishing_a_shared_block_again_purges_nothing()
    {
        _site.Remove("nb");

        Publish([Page(1, "-1,1158,1", "nb")], "nb");

        await Task.Delay(TimeSpan.FromMilliseconds(200));
        Assert.Empty(_tree.LookedBelow);
        Assert.False(_gradualPurge.Status.IsRunning || _cloudflare.PurgedUrls.IsCompleted);
    }

    [Fact]
    public void A_failed_lookup_does_not_stop_the_change()
    {
        _site.Fails = true;
        var before = new ContentUnpublishingNotification(_page, new EventMessages());

        _before.Handle(before);

        Assert.Empty(RemovedUrls.From(before).Urls);
    }

    private async Task AssertPurged(string[] paths)
    {
        string[] purged = await _cloudflare.PurgedUrls.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(paths.Select(path => Site + path).Order(), purged.Order());
    }

    // Publishes pages with no changes of their own. A new page has a new name, which is a change.
    private void Publish(IContent[] pages, params string[] returning)
    {
        foreach (IContent page in pages) page.ResetDirtyProperties(rememberDirty: false);

        // Umbraco sends one notification per page before the publish, and one for all of them after it.
        foreach (IContent page in pages) _publish.Handle(new ContentPublishingNotification(page, new EventMessages()));
        _site.Add(returning);
        _publish.Handle(new ContentPublishedNotification(pages, new EventMessages()));
    }

    private static IContent HelpPageBelow(int id, IContent parent)
    {
        Content page = Page(id, $"{parent.Path},{id}", "helpPage", ["nb"]);
        page.ParentId = parent.Id;
        return page;
    }

    private static Content Page(int id, string path, params string[] cultures) => Page(id, path, "articlePage", cultures);

    private static Content Page(int id, string path, string alias, string[] cultures, ContentVariation variations = ContentVariation.Culture)
    {
        var type = new ContentType(new DefaultShortStringHelper(new DefaultShortStringHelperConfig()), -1)
        {
            Alias = alias,
            Variations = variations,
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

        public void Add(params string[] cultures) => _live.UnionWith(cultures);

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
            ( >= 5000, true, "nb") => $"{Site}/{content.Id}/",
            ( >= 5000, true, _) => $"{Site}/{culture}/{content.Id}/",
            _ => null,
        };
    }

    // Answers only the lookups of a page and of the pages below one.
    public class Tree : DispatchProxy
    {
        public Dictionary<int, IContent> Pages { get; } = [];

        public Dictionary<int, IContent[]> Below { get; } = [];

        public List<int> LookedBelow { get; } = [];

        public bool FailsBelow { get; set; }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            switch (targetMethod?.Name)
            {
                case "GetById" when args is [int id]:
                    return Pages.GetValueOrDefault(id);
                case "GetPagedDescendants" when FailsBelow:
                    throw new TimeoutException();
                case "GetPagedDescendants" when args is [int id, long page, int size, ..]:
                    LookedBelow.Add(id);
                    IContent[] below = Below.GetValueOrDefault(id, []);
                    args[3] = (long)below.Length;
                    return below.Skip((int)page * size).Take(size).ToArray();
                default:
                    throw new NotSupportedException(targetMethod?.Name);
            }
        }
    }
}

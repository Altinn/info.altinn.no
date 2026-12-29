using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services.Navigation;
using Umbraco.Cms.Core.Web;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.EditorGuides;

namespace Infoportal.Cms.CachePurge.Services;

// Splits the site into steps of at most FullPurgeMaxPagesPerStep pages, each purged by the URL prefixes of the
// sections it holds. The prefixes are under this environment's host, as the zone is shared with the other
// environments.
public class FullPurgePlanner
{
    private readonly IDocumentNavigationQueryService _navigation;
    private readonly IUmbracoContextFactory _umbracoContextFactory;
    private readonly ContentUrlResolver _urlResolver;
    private readonly IOptionsMonitor<CloudflareOptions> _options;

    public FullPurgePlanner(
        IDocumentNavigationQueryService navigation,
        IUmbracoContextFactory umbracoContextFactory,
        ContentUrlResolver urlResolver,
        IOptionsMonitor<CloudflareOptions> options)
    {
        _navigation = navigation;
        _umbracoContextFactory = umbracoContextFactory;
        _urlResolver = urlResolver;
        _options = options;
    }

    // Reads the tree from the navigation structure and the published cache, which are in memory, as it runs in a
    // publish. Runs where ContentUrlResolver can, in a request or a notification handler, not on a background thread.
    public virtual IReadOnlyList<PurgeStep> PlanFullPurge()
    {
        string siteBaseUrl = _urlResolver.GetSiteBaseUrl();
        if (string.IsNullOrWhiteSpace(siteBaseUrl)) return [];

        using var context = _umbracoContextFactory.EnsureUmbracoContext();
        IPublishedContentCache? cache = context.UmbracoContext.Content;
        if (cache is null || !_navigation.TryGetRootKeys(out IEnumerable<Guid> rootKeys)) return [];

        CloudflareOptions opts = _options.CurrentValue;
        IEnumerable<string> extraUrls = opts.FullPurgeExtraPaths
            .Select(path => ContentUrlResolver.CombineUrl(siteBaseUrl, path));

        // By prefix, as the results are cached per search.
        IEnumerable<string> searchPrefixes = CachePurgeDispatcher.SearchPaths
            .Select(path => ToPrefix(ContentUrlResolver.CombineUrl(siteBaseUrl, path)));

        return BuildSteps(
            ReadSiteNodes(cache, siteBaseUrl, rootKeys), opts.FullPurgeMaxPagesPerStep, extraUrls, searchPrefixes);
    }

    // The page and those below it, as they are published now.
    public virtual IReadOnlyList<PurgeStep> PlanSection(Guid key)
    {
        string siteBaseUrl = _urlResolver.GetSiteBaseUrl();
        if (string.IsNullOrWhiteSpace(siteBaseUrl)) return [];

        using var context = _umbracoContextFactory.EnsureUmbracoContext();
        return context.UmbracoContext.Content is { } cache
            ? BuildSteps(ReadSiteNodes(cache, siteBaseUrl, [key]), _options.CurrentValue.FullPurgeMaxPagesPerStep, [])
            : [];
    }

    // The URLs of pages split into smaller sections, and the extra ones, go in a last step of their own.
    public static IReadOnlyList<PurgeStep> BuildSteps(
        IEnumerable<SiteNode> roots,
        int maxPagesPerStep,
        IEnumerable<string> extraUrls,
        IEnumerable<string>? extraPrefixes = null)
    {
        int maxPages = Math.Max(1, maxPagesPerStep);
        List<SiteNode> sections = [];
        List<string> remainingUrls = [.. extraUrls];
        string[] remainingPrefixes = [.. extraPrefixes ?? []];

        foreach (SiteNode root in roots)
            CollectSections(root, maxPages, sections, remainingUrls);

        List<PurgeStep> steps = PackSections(sections, maxPages);
        if (remainingUrls.Count > 0 || remainingPrefixes.Length > 0)
            steps.Add(new PurgeStep(remainingPrefixes, remainingUrls.Distinct(StringComparer.Ordinal).ToArray()));
        return steps;
    }

    // Cloudflare's prefix format: host and path, no scheme. The trailing slash keeps /hjelp/ from matching
    // /hjelpemidler, so the section's own URL is purged by exact URL as well.
    public static string ToPrefix(string absoluteUrl)
    {
        Uri uri = new(absoluteUrl);
        string path = uri.AbsolutePath.EndsWith('/') ? uri.AbsolutePath : uri.AbsolutePath + "/";
        return uri.Authority + path;
    }

    // A section is the largest subtree that fits in one step. Pages without a URL, such as containers, have no
    // prefix to purge by, so the planner looks at their children instead.
    private static void CollectSections(SiteNode node, int maxPages, List<SiteNode> sections, List<string> remainingUrls)
    {
        if (node.Urls.Count > 0 && node.PageCount <= maxPages)
        {
            sections.Add(node);
            return;
        }

        remainingUrls.AddRange(node.Urls);
        foreach (SiteNode child in node.Children())
            CollectSections(child, maxPages, sections, remainingUrls);
    }

    private static List<PurgeStep> PackSections(List<SiteNode> sections, int maxPages)
    {
        List<PurgeStep> steps = [];
        List<SiteNode> current = [];
        int pages = 0;

        foreach (SiteNode section in sections)
        {
            if (current.Count > 0 && pages + section.PageCount > maxPages)
            {
                steps.Add(ToStep(current));
                current = [];
                pages = 0;
            }
            current.Add(section);
            pages += section.PageCount;
        }

        if (current.Count > 0) steps.Add(ToStep(current));
        return steps;
    }

    private static PurgeStep ToStep(List<SiteNode> sections)
    {
        string[] urls = sections.SelectMany(s => s.Urls).Distinct(StringComparer.Ordinal).ToArray();
        string[] prefixes = urls.Select(ToPrefix).Distinct(StringComparer.Ordinal).ToArray();
        return new PurgeStep(prefixes, urls);
    }

    // Unpublished pages, and so the pages below them, are left out: they are not on the site. Shared blocks have
    // addresses in Umbraco, but the site shows nothing there.
    private IReadOnlyList<SiteNode> ReadSiteNodes(IPublishedContentCache cache, string siteBaseUrl, IEnumerable<Guid> keys) =>
        keys
            .Where(key => key != SortingRules.SharedBlocksKey)
            .Select(key => cache.GetById(key))
            .OfType<IPublishedContent>()
            .Where(content => !EditorGuideContentTypes.Contains(content.ContentType.Alias))
            .Select(content => ToSiteNode(content, cache, siteBaseUrl))
            .ToList();

    private SiteNode ToSiteNode(IPublishedContent content, IPublishedContentCache cache, string siteBaseUrl) => new(
        _urlResolver.GetPublishedUrls(content, siteBaseUrl),
        1 + (_navigation.TryGetDescendantsKeys(content.Key, out IEnumerable<Guid> descendants) ? descendants.Count() : 0),
        () => _navigation.TryGetChildrenKeys(content.Key, out IEnumerable<Guid> children)
            ? ReadSiteNodes(cache, siteBaseUrl, children)
            : []);
}

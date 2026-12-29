using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Infoportal.Cms.CachePurge.Jobs;
using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.EditorGuides;
using Infoportal.Cms.Hosting.Services;
using Infoportal.Cms.Search.Services;

namespace Infoportal.Cms.CachePurge.Services;

public enum CachePurgeReason
{
    Publish,
    Unpublish,
    Trash,
    Move,
    Sort,

    // The page was not on the site before a publish of it, or of a page above it.
    Return,
}

public class CachePurgeDispatcher
{
    private static readonly string[] SearchPaths = ["/sok/", "/nn/sok/", "/en/search/"];

    private readonly AffectedUrlResolver _resolver;
    private readonly FullPurgePlanner _planner;
    private readonly GradualCachePurge _gradualPurge;
    private readonly SharedBlocks _sharedBlocks;
    private readonly EnvironmentResolver _envResolver;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<CachePurgeDispatcher> _logger;

    public CachePurgeDispatcher(
        AffectedUrlResolver resolver,
        FullPurgePlanner planner,
        GradualCachePurge gradualPurge,
        SharedBlocks sharedBlocks,
        EnvironmentResolver envResolver,
        IOptionsMonitor<CloudflareOptions> options,
        IServiceScopeFactory scopeFactory,
        ILogger<CachePurgeDispatcher> logger)
    {
        _resolver = resolver;
        _planner = planner;
        _gradualPurge = gradualPurge;
        _sharedBlocks = sharedBlocks;
        _envResolver = envResolver;
        _options = options;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    /// <param name="removed">Addresses that the change took away, which can't be looked up afterwards.</param>
    /// <param name="returned">Addresses affected by the pages that the change put on the site.</param>
    public void Dispatch(
        IEnumerable<IContent> entities,
        CachePurgeReason reason,
        RemovedAddresses? removed = null,
        ReturnedAddresses? returned = null)
    {
        HashSet<string> urls = new(StringComparer.Ordinal);
        HashSet<string> ownUrls = new(StringComparer.Ordinal);
        bool forcePurgeEverything = false;
        bool anyIndexable = false;
        List<int> contentIds = [];

        foreach (IContent content in entities.Where(IsOnSite).Where(content => !_sharedBlocks.Contains(content.Path)))
        {
            contentIds.Add(content.Id);
            if (ContentTextExtractor.IsIndexable(content.ContentType.Alias)) anyIndexable = true;
            try
            {
                AffectedUrlSet result = _resolver.Resolve(content, reason);
                urls.UnionWith(result.Urls);
                ownUrls.UnionWith(_resolver.GetOwnUrls(content));
                if (result.ForcePurgeEverything) forcePurgeEverything = true;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to resolve URLs for content {ContentId} (reason={Reason})", content.Id, reason);
            }
        }

        string[] searchPrefixes =
            anyIndexable && reason is CachePurgeReason.Publish or CachePurgeReason.Unpublish or CachePurgeReason.Trash
                ? BuildSearchPrefixes()
                : [];

        returned ??= new ReturnedAddresses();
        urls.UnionWith(returned.Urls);

        // Never queued: a purge of the whole site replaces the queue, and does not know pages that are gone.
        removed ??= new RemovedAddresses();
        urls.UnionWith(removed.Listings);
        urls.ExceptWith(removed.Urls);

        if (forcePurgeEverything) DispatchPurgeEverything(reason);

        int threshold = _options.CurrentValue.AffectedUrlThreshold;
        if (urls.Count > threshold)
        {
            // The changed pages do not wait in the queue, so editors see their change, unless they are many themselves.
            if (ownUrls.Count > threshold) ownUrls.Clear();
            if (!forcePurgeEverything) EnqueueInBatches(urls.Except(ownUrls).ToArray(), reason);
            urls = ownUrls;
        }

        if (!forcePurgeEverything) EnqueueSections(removed.SectionsWithLinks.Union(returned.Sections), reason);

        urls.UnionWith(removed.Urls);
        string[] prefixes = [.. removed.Prefixes, .. searchPrefixes];
        if (urls.Count == 0 && prefixes.Length == 0) return;

        SchedulePurge(urls.ToArray(), prefixes, contentIds.ToArray(), reason);
    }

    // Editor guides are read in the backoffice only. Without this they have no URL and no rule, which escalates to
    // a purge of the whole site.
    public static bool IsOnSite(IContent content) => !EditorGuideContentTypes.Contains(content.ContentType.Alias);

    public void DispatchMove(IEnumerable<IContent> moved, RemovedAddresses oldAddresses)
    {
        DispatchPurgeEverything(CachePurgeReason.Move);
        if (oldAddresses.IsEmpty) return;

        SchedulePurge(
            oldAddresses.Urls.ToArray(),
            oldAddresses.Prefixes.ToArray(),
            moved.Select(content => content.Id).ToArray(),
            CachePurgeReason.Move);
    }

    private void DispatchPurgeEverything(CachePurgeReason reason)
    {
        try
        {
            IReadOnlyList<PurgeStep> steps = _planner.PlanFullPurge();
            if (steps.Count == 0)
            {
                _logger.LogWarning("Cache purge ({Reason}): no site URL for this environment, nothing to purge", reason);
                return;
            }

            _logger.LogWarning("Cache purge ({Reason}): purging the whole site in {Steps} steps", reason, steps.Count);
            _gradualPurge.StartFullPurge(steps, reason.ToString());
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Cache purge ({Reason}): failed to plan a purge of the whole site", reason);
        }
    }

    // More URLs than the threshold are purged a batch at a time, like the steps of a purge of the whole site.
    private void EnqueueInBatches(string[] urls, CachePurgeReason reason)
    {
        int batchSize = Math.Max(1, _options.CurrentValue.AffectedUrlThreshold);
        PurgeStep[] steps = urls.Chunk(batchSize).Select(batch => new PurgeStep([], batch)).ToArray();
        _logger.LogInformation("Cache purge ({Reason}): purging {Count} URLs in {Steps} steps", reason, urls.Length, steps.Length);
        _gradualPurge.Enqueue(steps, reason.ToString());
    }

    private void EnqueueSections(IEnumerable<Guid> sections, CachePurgeReason reason)
    {
        try
        {
            foreach (Guid section in sections) _gradualPurge.Enqueue(_planner.PlanSection(section), reason.ToString());
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Cache purge ({Reason}): failed to plan a purge of a section", reason);
        }
    }

    private string[] BuildSearchPrefixes()
    {
        string siteBaseUrl = _envResolver.ResolveForCurrentEnvironment(_options.CurrentValue.SiteBaseUrls);
        return Uri.TryCreate(siteBaseUrl, UriKind.Absolute, out _) ? SearchPrefixes(siteBaseUrl) : [];
    }

    // By prefix, as the results are cached per search.
    public static string[] SearchPrefixes(string siteBaseUrl) =>
        SearchPaths.Select(path => FullPurgePlanner.ToPrefix(ContentUrlResolver.CombineUrl(siteBaseUrl, path))).ToArray();

    private void SchedulePurge(string[] urls, string[] prefixes, int[] contentIds, CachePurgeReason reason)
    {
        _ = Task.Run(async () =>
        {
            // Fresh scope — the notification-handling scope may be disposed by now.
            using IServiceScope scope = _scopeFactory.CreateScope();
            ICloudflareCachePurgeService purge = scope.ServiceProvider.GetRequiredService<ICloudflareCachePurgeService>();
            ILogger<CachePurgeDispatcher> logger = scope.ServiceProvider.GetRequiredService<ILogger<CachePurgeDispatcher>>();

            try
            {
                logger.LogInformation(
                    "Cache purge ({Reason}): purging {Urls} URLs and {Prefixes} prefixes", reason, urls.Length, prefixes.Length);
                await Task.WhenAll(purge.PurgeUrlsAsync(urls), purge.PurgePrefixesAsync(prefixes));
            }
            catch (Exception ex)
            {
                // SECURITY: log content IDs only, not URLs — they'd land in Loki and could leak draft slugs / future unlisted paths.
                logger.LogError(ex,
                    "Cloudflare cache purge failed ({Reason}): {Count} URLs, contentIds=[{Ids}]",
                    reason, urls.Length, string.Join(",", contentIds));
            }
        });
    }
}

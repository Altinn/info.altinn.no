using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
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
}

public class CachePurgeDispatcher
{
    private static readonly string[] SearchPaths = ["/sok/", "/nn/sok/", "/en/search/"];
    private const string StartPageAlias = "startPage";

    private readonly AffectedUrlResolver _resolver;
    private readonly EnvironmentResolver _envResolver;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<CachePurgeDispatcher> _logger;

    public CachePurgeDispatcher(
        AffectedUrlResolver resolver,
        EnvironmentResolver envResolver,
        IOptionsMonitor<CloudflareOptions> options,
        IServiceScopeFactory scopeFactory,
        ILogger<CachePurgeDispatcher> logger)
    {
        _resolver = resolver;
        _envResolver = envResolver;
        _options = options;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public void Dispatch(IEnumerable<IContent> entities, CachePurgeReason reason)
    {
        HashSet<string> urls = new(StringComparer.Ordinal);
        bool forcePurgeEverything = false;
        bool anyIndexable = false;
        bool anyStartPage = false;
        List<int> contentIds = [];

        foreach (IContent content in entities.Where(IsOnSite))
        {
            contentIds.Add(content.Id);
            if (content.ContentType.Alias.Equals(StartPageAlias, StringComparison.OrdinalIgnoreCase)) anyStartPage = true;
            if (ContentTextExtractor.IsIndexable(content.ContentType.Alias)) anyIndexable = true;
            try
            {
                AffectedUrlSet result = _resolver.Resolve(content, reason);
                foreach (string url in result.Urls) urls.Add(url);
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

        if (urls.Count == 0 && !forcePurgeEverything && searchPrefixes.Length == 0 && !anyStartPage) return;

        // The frontend's copy of the start page holds every start page property, not only those that escalate to
        // purge_everything. A node without a URL, such as the banner it picks, escalates and so purges the copy too.
        PurgeRequest request = new(urls.ToArray(), forcePurgeEverything, searchPrefixes, contentIds.ToArray(), reason)
        {
            PurgeGlobalData = anyStartPage,
        };
        SchedulePurge(request);
    }

    // Editor guides are read in the backoffice only. Without this they have no URL and no rule, which escalates to
    // purge_everything.
    public static bool IsOnSite(IContent content) => !EditorGuideContentTypes.Contains(content.ContentType.Alias);

    public void DispatchPurgeEverything(CachePurgeReason reason)
    {
        SchedulePurge(new PurgeRequest([], ForcePurgeEverything: true, SearchPrefixes: [], ContentIds: [], reason));
    }

    private string[] BuildSearchPrefixes()
    {
        string siteBaseUrl = _envResolver.ResolveForCurrentEnvironment(_options.CurrentValue.SiteBaseUrls);
        if (string.IsNullOrWhiteSpace(siteBaseUrl) || !Uri.TryCreate(siteBaseUrl, UriKind.Absolute, out Uri? uri))
            return [];

        // Host + path, no scheme — Cloudflare prefix format. Matches the per-env host the
        // URL purge already targets, so only the configured env host is purged.
        return SearchPaths.Select(p => $"{uri.Authority}{p}").ToArray();
    }

    private void SchedulePurge(PurgeRequest request)
    {
        CloudflareOptions opts = _options.CurrentValue;
        bool purgeEverything = request.ForcePurgeEverything || request.Urls.Length > opts.AffectedUrlThreshold;
        TimeSpan propagation = TimeSpan.FromSeconds(Math.Max(0, opts.GlobalDataPropagationSeconds));

        _ = Task.Run(async () =>
        {
            // Fresh scope — the notification-handling scope may be disposed by now.
            using IServiceScope scope = _scopeFactory.CreateScope();
            ILogger<CachePurgeDispatcher> logger = scope.ServiceProvider.GetRequiredService<ILogger<CachePurgeDispatcher>>();

            if (request.PurgeGlobalData || purgeEverything)
            {
                IGlobalDataCachePurgeService globalData = scope.ServiceProvider.GetRequiredService<IGlobalDataCachePurgeService>();
                if (await TryPurgeGlobalDataAsync(globalData, logger, request)) await Task.Delay(propagation);
            }

            ICloudflareCachePurgeService purge = scope.ServiceProvider.GetRequiredService<ICloudflareCachePurgeService>();
            await PurgePagesAsync(purge, logger, request, purgeEverything, opts.AffectedUrlThreshold);
        });
    }

    private static async Task<bool> TryPurgeGlobalDataAsync(
        IGlobalDataCachePurgeService globalData, ILogger logger, PurgeRequest request)
    {
        try
        {
            bool purged = await globalData.PurgeAsync();
            if (purged) logger.LogInformation("Cache purge ({Reason}): purged the frontend's global data", request.Reason);
            return purged;
        }
        catch (Exception ex)
        {
            // Pages are purged anyway. The frontend refreshes its copy within an hour.
            logger.LogError(ex, "Global data purge failed ({Reason}): contentIds=[{Ids}]",
                request.Reason, string.Join(",", request.ContentIds));
            return false;
        }
    }

    private static async Task PurgePagesAsync(
        ICloudflareCachePurgeService purge, ILogger logger, PurgeRequest request, bool purgeEverything, int threshold)
    {
        string[] urls = request.Urls;
        try
        {
            if (purgeEverything)
            {
                logger.LogWarning(
                    "Cache purge ({Reason}): purge_everything (force={Force}, threshold={Threshold}, {Count} collected URLs discarded)",
                    request.Reason, request.ForcePurgeEverything, threshold, urls.Length);
                await purge.PurgeEverythingAsync();
                return;
            }
            if (urls.Length > 0)
            {
                logger.LogInformation("Cache purge ({Reason}): purging {Count} URLs", request.Reason, urls.Length);
                await purge.PurgeUrlsAsync(urls);
            }
            if (request.SearchPrefixes.Length > 0)
            {
                logger.LogInformation("Cache purge ({Reason}): purging {Count} search prefixes", request.Reason, request.SearchPrefixes.Length);
                await purge.PurgePrefixesAsync(request.SearchPrefixes);
            }
        }
        catch (Exception ex)
        {
            // SECURITY: log content IDs only, not URLs — they'd land in Loki and could leak draft slugs / future unlisted paths.
            logger.LogError(ex,
                "Cloudflare cache purge failed ({Reason}): {Count} URLs, contentIds=[{Ids}]",
                request.Reason, urls.Length, string.Join(",", request.ContentIds));
        }
    }

    private sealed record PurgeRequest(
        string[] Urls, bool ForcePurgeEverything, string[] SearchPrefixes, int[] ContentIds, CachePurgeReason Reason)
    {
        public bool PurgeGlobalData { get; init; }
    }
}

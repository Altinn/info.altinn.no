using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Web;
using Umbraco.Extensions;
using Infoportal.Cms.Hosting.Services;

namespace Infoportal.Cms.CachePurge.Services;

// Returns ABSOLUTE public URLs (Cloudflare's purge_cache rejects relative paths). Must run
// inside a notification handler — IUmbracoContextFactory isn't background-thread safe.
public class ContentUrlResolver
{
    private const string BokmalCulture = "nb";

    // The site shows the bokmål version of a page under these prefixes when the page has no address in the language.
    private static readonly string[] CulturesWithFallback = ["nn", "en"];

    private readonly IUmbracoContextFactory _umbracoContextFactory;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly EnvironmentResolver _envResolver;
    private readonly ILogger<ContentUrlResolver> _logger;

    public ContentUrlResolver(
        IUmbracoContextFactory umbracoContextFactory,
        IOptionsMonitor<CloudflareOptions> options,
        EnvironmentResolver envResolver,
        ILogger<ContentUrlResolver> logger)
    {
        _umbracoContextFactory = umbracoContextFactory;
        _options = options;
        _envResolver = envResolver;
        _logger = logger;
    }

    public string GetSiteBaseUrl() =>
        _envResolver.ResolveForCurrentEnvironment(_options.CurrentValue.SiteBaseUrls);

    public virtual string? GetContentUrl(IContent content, string culture)
    {
        string siteBaseUrl = GetSiteBaseUrl();
        if (string.IsNullOrWhiteSpace(siteBaseUrl)) return null;

        try
        {
            using var ctx = _umbracoContextFactory.EnsureUmbracoContext();
            IPublishedContent? published = ctx.UmbracoContext.Content?.GetById(content.Id);
            if (published == null) return null;

            string relativeUrl = published.Url(culture, UrlMode.Relative);
            if (string.IsNullOrEmpty(relativeUrl) || relativeUrl == "#") return null;

            return CombineUrl(siteBaseUrl, relativeUrl);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to resolve URL for content {ContentId} ({Culture})", content.Id, culture);
            return null;
        }
    }

    // Every address the site serves the content at, also in the languages where it falls back to bokmål.
    public IEnumerable<string> GetUrlsForAllCultures(IContent content)
    {
        // Invariant content has no PublishedCultures — single null-culture pass.
        return GetUrls(content, content.PublishedCultures.Any() ? content.PublishedCultures : [string.Empty]);
    }

    // The addresses the content has until a change under way takes effect, which content itself may no longer reflect.
    public IEnumerable<string> GetLiveUrls(IContent content) => GetUrls(content, GetLiveCultures(content));

    public virtual IReadOnlyCollection<string> GetLiveCultures(IContent content)
    {
        using var ctx = _umbracoContextFactory.EnsureUmbracoContext();
        return ctx.UmbracoContext.Content?.GetById(content.Id)?.Cultures.Keys.ToArray() ?? [];
    }

    private IEnumerable<string> GetUrls(IContent content, IEnumerable<string> cultures)
    {
        Dictionary<string, string> urls = new(StringComparer.OrdinalIgnoreCase);
        foreach (string culture in cultures)
        {
            string? url = GetContentUrl(content, culture);
            if (!string.IsNullOrEmpty(url)) urls[culture] = url;
        }

        return urls.Values.Concat(FallbackUrls(urls));
    }

    // A page published in a language has no address there when a page above it lacks the language, so it falls back too.
    private IEnumerable<string> FallbackUrls(Dictionary<string, string> urls)
    {
        if (!urls.TryGetValue(BokmalCulture, out string? bokmalUrl)) return [];

        string baseUrl = GetSiteBaseUrl().TrimEnd('/');
        return CulturesWithFallback
            .Where(culture => !urls.ContainsKey(culture))
            .Select(culture => $"{baseUrl}/{culture}{bokmalUrl[baseUrl.Length..]}");
    }

    public static string CombineUrl(string siteBaseUrl, string relativeUrl)
    {
        string baseUrl = siteBaseUrl.TrimEnd('/');
        string path = relativeUrl.StartsWith('/') ? relativeUrl : "/" + relativeUrl;
        return baseUrl + path;
    }
}

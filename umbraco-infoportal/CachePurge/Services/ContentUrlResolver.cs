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

    // Everything the site serves in these languages at or below the content starts with one of these.
    public IReadOnlyList<string> GetSectionUrls(IContent content, IEnumerable<string> cultures) =>
        WithFallbackUrls(AddressesByCulture(content, cultures), GetSiteBaseUrl());

    private IEnumerable<string> GetUrls(IContent content, IEnumerable<string> cultures)
    {
        Dictionary<string, string> urls = AddressesByCulture(content, cultures);
        return urls.Values.Concat(FallbackUrls(urls));
    }

    private Dictionary<string, string> AddressesByCulture(IContent content, IEnumerable<string> cultures)
    {
        Dictionary<string, string> urls = new(StringComparer.OrdinalIgnoreCase);
        foreach (string culture in cultures)
        {
            string? url = GetContentUrl(content, culture);
            if (!string.IsNullOrEmpty(url)) urls[culture] = url;
        }

        return urls;
    }

    // A page published in a language has no address there when a page above it lacks the language, so it falls back too.
    private IEnumerable<string> FallbackUrls(Dictionary<string, string> urls)
    {
        if (!urls.TryGetValue(BokmalCulture, out string? bokmalUrl)) return [];

        return CulturesWithFallback
            .Where(culture => !urls.ContainsKey(culture))
            .Select(culture => ToFallbackUrl(bokmalUrl, culture, GetSiteBaseUrl()));
    }

    private static string ToFallbackUrl(string bokmalUrl, string culture, string siteBaseUrl)
    {
        string baseUrl = siteBaseUrl.TrimEnd('/');
        return $"{baseUrl}/{culture}{bokmalUrl[baseUrl.Length..]}";
    }

    // For many pages at once: the caller holds the Umbraco context, which Url() needs. The caller also purges by prefix,
    // so the fallback addresses are always included: a page below may lack a language that this page has.
    public IReadOnlyList<string> GetPublishedUrls(IPublishedContent published, string siteBaseUrl)
    {
        // Invariant content has a single culture, the empty string.
        IEnumerable<string> cultures = published.Cultures.Count > 0 ? published.Cultures.Keys : [string.Empty];
        try
        {
            Dictionary<string, string> urls = cultures
                .Select(culture => (culture, url: published.Url(culture, UrlMode.Relative)))
                .Where(address => !string.IsNullOrEmpty(address.url) && address.url != "#")
                .ToDictionary(
                    address => address.culture, address => CombineUrl(siteBaseUrl, address.url), StringComparer.OrdinalIgnoreCase);
            return WithFallbackUrls(urls, siteBaseUrl);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to resolve URLs for content {ContentId}", published.Id);
            return [];
        }
    }

    public static IReadOnlyList<string> WithFallbackUrls(IReadOnlyDictionary<string, string> urls, string siteBaseUrl)
    {
        IEnumerable<string> fallbackUrls = urls.TryGetValue(BokmalCulture, out string? bokmalUrl)
            ? CulturesWithFallback.Select(culture => ToFallbackUrl(bokmalUrl, culture, siteBaseUrl))
            : [];

        return urls.Values.Concat(fallbackUrls).Distinct(StringComparer.Ordinal).ToList();
    }

    public static string CombineUrl(string siteBaseUrl, string relativeUrl)
    {
        string baseUrl = siteBaseUrl.TrimEnd('/');
        string path = relativeUrl.StartsWith('/') ? relativeUrl : "/" + relativeUrl;
        return baseUrl + path;
    }
}

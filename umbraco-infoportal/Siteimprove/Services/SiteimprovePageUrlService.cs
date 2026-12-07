using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Routing;
using Umbraco.Cms.Core.Web;
using Umbraco.Extensions;

namespace Infoportal.Cms.Siteimprove.Services;

public class SiteimprovePageUrlService
{
    private readonly IUmbracoContextFactory _umbracoContextFactory;
    private readonly IPublishedUrlProvider _urlProvider;
    private readonly IOptionsMonitor<SiteimproveOptions> _options;

    public SiteimprovePageUrlService(
        IUmbracoContextFactory umbracoContextFactory,
        IPublishedUrlProvider urlProvider,
        IOptionsMonitor<SiteimproveOptions> options)
    {
        _umbracoContextFactory = umbracoContextFactory;
        _urlProvider = urlProvider;
        _options = options;
    }

    public string? SourceHost(string environmentName)
        => SourceHostOutsideProd(_options.CurrentValue.PublicUrl, environmentName);

    public async Task<string?> GetPublicUrlAsync(Guid key, string? culture)
    {
        using var contextReference = _umbracoContextFactory.EnsureUmbracoContext();
        IPublishedContent? content = await contextReference.UmbracoContext.Content!.GetByIdAsync(key, preview: false);
        if (content is null)
        {
            return null;
        }

        if (!string.IsNullOrWhiteSpace(culture)
            && content.ContentType.VariesByCulture()
            && !content.Cultures.ContainsKey(culture))
        {
            return null;
        }

        return ToPublicUrl(_options.CurrentValue.PublicUrl, _urlProvider.GetUrl(content, UrlMode.Relative, culture));
    }

    /// <summary>
    /// The host Siteimprove's findings come from, outside prod, where they are not about the environment's own pages.
    /// </summary>
    public static string? SourceHostOutsideProd(string publicUrl, string environmentName)
    {
        if (environmentName == "prod" || !Uri.TryCreate(publicUrl, UriKind.Absolute, out Uri? site))
        {
            return null;
        }

        return site.Host;
    }

    public static string? ToPublicUrl(string publicUrl, string? umbracoUrl)
    {
        if (string.IsNullOrWhiteSpace(umbracoUrl) || umbracoUrl == "#")
        {
            return null;
        }

        if (!Uri.TryCreate(publicUrl, UriKind.Absolute, out Uri? site)
            || (site.Scheme != Uri.UriSchemeHttps && site.Scheme != Uri.UriSchemeHttp))
        {
            return null;
        }

        // Umbraco gives an absolute URL instead when the page's domain differs from the backoffice's host. The scheme
        // check matters on Linux, where a path such as /side/ parses as an absolute file: URI.
        string path = Uri.TryCreate(umbracoUrl, UriKind.Absolute, out Uri? absolute)
            && (absolute.Scheme == Uri.UriSchemeHttps || absolute.Scheme == Uri.UriSchemeHttp)
            ? absolute.PathAndQuery
            : umbracoUrl;

        return new Uri(site, path).AbsoluteUri;
    }
}

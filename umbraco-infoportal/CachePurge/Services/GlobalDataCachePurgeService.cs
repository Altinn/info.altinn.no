using System.Net.Http.Headers;
using Microsoft.Extensions.Options;
using Infoportal.Cms.Hosting.Services;

namespace Infoportal.Cms.CachePurge.Services;

// Deletes the copies of the start page that the frontend keeps in Workers KV for the banner and other start page fields.
public class GlobalDataCachePurgeService : IGlobalDataCachePurgeService
{
    private const string PurgePath = "/api/global-data";

    private readonly HttpClient _http;
    private readonly EnvironmentResolver _envResolver;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly ILogger<GlobalDataCachePurgeService> _logger;

    public GlobalDataCachePurgeService(
        HttpClient http,
        EnvironmentResolver envResolver,
        IOptionsMonitor<CloudflareOptions> options,
        ILogger<GlobalDataCachePurgeService> logger)
    {
        _http = http;
        _envResolver = envResolver;
        _options = options;
        _logger = logger;
    }

    public async Task<bool> PurgeAsync(CancellationToken ct = default)
    {
        CloudflareOptions opts = _options.CurrentValue;
        Uri? purgeUrl = ResolvePurgeUrl(opts);
        if (purgeUrl is null || string.IsNullOrWhiteSpace(opts.GlobalDataPurgeToken))
        {
            _logger.LogDebug("Global data purge skipped — no site URL or token for this environment");
            return false;
        }

        using HttpRequestMessage request = new(HttpMethod.Delete, purgeUrl)
        {
            Headers = { Authorization = new AuthenticationHeaderValue("Bearer", opts.GlobalDataPurgeToken.Trim()) },
        };
        using HttpResponseMessage response = await _http.SendAsync(request, ct);
        response.EnsureSuccessStatusCode();
        return true;
    }

    private Uri? ResolvePurgeUrl(CloudflareOptions opts)
    {
        string siteBaseUrl = _envResolver.ResolveForCurrentEnvironment(opts.SiteBaseUrls);
        return Uri.TryCreate(siteBaseUrl, UriKind.Absolute, out Uri? baseUri) ? new Uri(baseUri, PurgePath) : null;
    }
}

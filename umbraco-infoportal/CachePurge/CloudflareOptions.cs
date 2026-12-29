namespace Infoportal.Cms.CachePurge;

public class CloudflareOptions
{
    // ZoneId + ApiToken come from per-env Azure Key Vault via env vars (Cloudflare__ZoneId etc.).
    // Local dev: `dotnet user-secrets set "Cloudflare:ApiToken"` — never git-tracked appsettings.
    public bool Enabled { get; set; } = true;
    public string ZoneId { get; set; } = "";
    public string ApiToken { get; set; } = "";

    // Value lives in appsettings.json; overridable per-env for test scenarios (mock server).
    public string ApiHost { get; set; } = "";

    // Per-env public site URLs, looked up by EnvironmentResolver's parsed env name.
    public Dictionary<string, string> SiteBaseUrls { get; set; } = new();

    public bool IsConfigured =>
        Enabled && !string.IsNullOrWhiteSpace(ApiToken) && !string.IsNullOrWhiteSpace(ZoneId);

    public int MaxUrlsPerRequest { get; set; } = 30;
    public int TimeoutSeconds { get; set; } = 5;

    // A page has up to three addresses, one per language, so this is about 50 pages.
    public int AffectedUrlThreshold { get; set; } = 150;

    // A purge of the whole site goes section by section, so the pages are not all rebuilt against Umbraco at once.
    public int FullPurgeStepIntervalSeconds { get; set; } = 30;
    public int FullPurgeMaxPagesPerStep { get; set; } = 500;

    // Pages Astro serves outside the content tree, purged in the last step.
    public string[] FullPurgeExtraPaths { get; set; } =
    [
        "/sitemap.xml", "/nb/sitemap.xml", "/nn/sitemap.xml", "/en/sitemap.xml",
        "/robots.txt", "/llms.txt", "/.well-known/security.txt",
    ];
}

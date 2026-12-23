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

    public int MaxUrlsPerRequest { get; set; } = 30;
    public int TimeoutSeconds { get; set; } = 5;
    public int AffectedUrlThreshold { get; set; } = 50;

    // Shared with the frontend's GLOBAL_DATA_PURGE_TOKEN, from Key Vault like ApiToken. Empty skips the call.
    public string GlobalDataPurgeToken { get; set; } = "";

    // Workers KV can take up to a minute to show a delete everywhere. Purging pages before that could cache them
    // again with the old header and footer.
    public int GlobalDataPropagationSeconds { get; set; } = 60;
}

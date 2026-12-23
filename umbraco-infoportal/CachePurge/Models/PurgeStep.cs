namespace Infoportal.Cms.CachePurge.Models;

// Prefixes are host and path without the scheme, as Cloudflare takes them. Urls are absolute.
public record PurgeStep(IReadOnlyList<string> Prefixes, IReadOnlyList<string> Urls);

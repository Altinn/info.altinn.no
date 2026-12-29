namespace Infoportal.Cms.CachePurge.Models;

// Prefixes cover the sections that are too large to look up every page in. They are in Cloudflare's format, as
// FullPurgePlanner.ToPrefix gives.
public class RemovedAddresses
{
    public HashSet<string> Urls { get; } = new(StringComparer.Ordinal);

    public HashSet<string> Prefixes { get; } = new(StringComparer.Ordinal);

    // Sections that are too large to look up every page in, where pages that stay link to an address that goes away.
    public HashSet<Guid> SectionsWithLinks { get; } = [];

    public bool IsEmpty => Urls.Count == 0 && Prefixes.Count == 0;

    public void Add(RemovedAddresses other)
    {
        Urls.UnionWith(other.Urls);
        Prefixes.UnionWith(other.Prefixes);
        SectionsWithLinks.UnionWith(other.SectionsWithLinks);
    }
}

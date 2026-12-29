namespace Infoportal.Cms.CachePurge.Models;

// Prefixes cover the sections that are too large to look up every page in. They are in Cloudflare's format, as
// FullPurgePlanner.ToPrefix gives.
public class RemovedAddresses
{
    public HashSet<string> Urls { get; } = new(StringComparer.Ordinal);

    public HashSet<string> Prefixes { get; } = new(StringComparer.Ordinal);

    public bool IsEmpty => Urls.Count == 0 && Prefixes.Count == 0;

    public void Add(RemovedAddresses other)
    {
        Urls.UnionWith(other.Urls);
        Prefixes.UnionWith(other.Prefixes);
    }
}

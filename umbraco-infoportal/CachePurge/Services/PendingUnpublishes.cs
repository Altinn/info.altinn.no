using System.Collections.Concurrent;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// The addresses to purge for content that Umbraco has unpublished, but may still serve.
/// </summary>
public class PendingUnpublishes
{
    private readonly ConcurrentDictionary<int, string[]> _removedUrls = new();

    public void Add(int contentId, string[] removedUrls) => _removedUrls[contentId] = removedUrls;

    public bool TryTake(int contentId, out string[] removedUrls)
    {
        bool found = _removedUrls.TryRemove(contentId, out string[]? urls);
        removedUrls = urls ?? [];
        return found;
    }
}

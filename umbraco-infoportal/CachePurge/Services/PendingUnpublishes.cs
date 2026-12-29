using System.Collections.Concurrent;
using System.Diagnostics.CodeAnalysis;
using Infoportal.Cms.CachePurge.Models;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// The addresses to purge for content that Umbraco has unpublished, but may still serve.
/// </summary>
public class PendingUnpublishes
{
    private readonly ConcurrentDictionary<int, RemovedAddresses> _removed = new();

    public void Add(int contentId, RemovedAddresses removed) => _removed[contentId] = removed;

    public bool TryTake(int contentId, [NotNullWhen(true)] out RemovedAddresses? removed) =>
        _removed.TryRemove(contentId, out removed);
}

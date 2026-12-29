using System.Collections.Concurrent;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// The languages that a publish under way puts on the site, by page. The state of the notification can't carry them:
/// when a page is published with those below it, Umbraco passes on only the state of the topmost one.
/// </summary>
public class PendingReturns
{
    private readonly ConcurrentDictionary<int, string[]> _cultures = new();

    // Also without languages, as a cancelled publish leaves its own behind.
    public void Set(int contentId, string[] cultures) => _cultures[contentId] = cultures;

    public string[] Take(int contentId) => _cultures.TryRemove(contentId, out string[]? cultures) ? cultures : [];
}

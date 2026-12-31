using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Infoportal.Cms.CachePurge.Models;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// The addresses affected when a page is put on the site, new or back again: those of the page and those below it, which
/// come back with it, and those of the pages that list them. What was on the site is looked up before the publish, as
/// Umbraco also calls a page published when it is not on the site, such as one below a page restored from the recycle bin.
/// </summary>
public class ReturnedUrls
{
    private readonly ContentUrlResolver _urlResolver;
    private readonly AffectedUrlResolver _affectedUrlResolver;
    private readonly PendingReturns _pending;
    private readonly SharedBlocks _sharedBlocks;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly ILogger<ReturnedUrls> _logger;

    public ReturnedUrls(
        ContentUrlResolver urlResolver,
        AffectedUrlResolver affectedUrlResolver,
        PendingReturns pending,
        SharedBlocks sharedBlocks,
        IOptionsMonitor<CloudflareOptions> options,
        ILogger<ReturnedUrls> logger)
    {
        _urlResolver = urlResolver;
        _affectedUrlResolver = affectedUrlResolver;
        _pending = pending;
        _sharedBlocks = sharedBlocks;
        _options = options;
        _logger = logger;
    }

    public void Remember(IEnumerable<IContent> publishing)
    {
        foreach (IContent content in publishing) _pending.Set(content.Id, FindReturningCultures(content));
    }

    public ReturnedAddresses Find(IEnumerable<IContent> published)
    {
        ReturnedAddresses addresses = new();
        Dictionary<int, string[]> returned = published
            .Select(content => (content, cultures: _pending.Take(content.Id)))
            .Where(page => page.cultures.Length > 0)
            .Where(page => CachePurgeDispatcher.IsOnSite(page.content) && !_sharedBlocks.Contains(page.content.Path))
            .ToDictionary(page => page.content.Id, page => page.cultures);

        foreach (IContent content in published.Where(content => returned.ContainsKey(content.Id)))
        {
            if (!ReturnsWithPageAbove(content, returned)) TryCollect(content, returned[content.Id], addresses);
        }

        return addresses;
    }

    // Invariant content has a single language, the empty string. A failure here must not stop the editor's change.
    private string[] FindReturningCultures(IContent content)
    {
        try
        {
            IEnumerable<string> publishing = content.ContentType.VariesByCulture() ? content.PublishedCultures : [string.Empty];
            return publishing.Except(_urlResolver.GetLiveCultures(content), StringComparer.OrdinalIgnoreCase).ToArray();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to look up whether content {ContentId} is on the site", content.Id);
            return [];
        }
    }

    // When a page is published with those below it, looking below the topmost page finds the others.
    private static bool ReturnsWithPageAbove(IContent content, Dictionary<int, string[]> returned) =>
        content.Path.Split(',').SkipLast(1).Any(id =>
            returned.TryGetValue(int.Parse(id), out string[]? above)
            && (above.Contains(string.Empty) || !returned[content.Id].Except(above, StringComparer.OrdinalIgnoreCase).Any()));

    // A failure here must not stop the purge of the published page.
    private void TryCollect(IContent content, string[] cultures, ReturnedAddresses addresses)
    {
        try
        {
            Collect(content, cultures, addresses);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to look up the addresses that came back with content {ContentId}", content.Id);
        }
    }

    // Runs while the editor waits, so above the threshold the rest of the section is purged step by step, and pages
    // elsewhere that list those pages expire.
    private void Collect(IContent content, string[] cultures, ReturnedAddresses addresses)
    {
        AddAffected(content, addresses);

        foreach (IContent descendant in _affectedUrlResolver.GetPagesBelow(content, cultures))
        {
            if (addresses.Urls.Count > _options.CurrentValue.AffectedUrlThreshold)
            {
                addresses.Sections.Add(content.Key);
                return;
            }

            AddAffected(descendant, addresses);
        }
    }

    private void AddAffected(IContent content, ReturnedAddresses addresses) =>
        addresses.Urls.UnionWith(_affectedUrlResolver.Resolve(content, CachePurgeReason.Return, addresses.SubtreesRead).Urls);
}

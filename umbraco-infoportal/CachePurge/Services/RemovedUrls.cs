using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// The addresses that go away when a page is deleted or unpublished, for the page and those below it, and those of the
/// pages that list it. They can only be looked up before the change: a deleted page has no parent either. Umbraco hands
/// the state of the notification before the change to the one after.
/// </summary>
public class RemovedUrls
{
    private const string StateKey = "Infoportal.CachePurge.RemovedUrls";

    private readonly ContentUrlResolver _urlResolver;
    private readonly AffectedUrlResolver _affectedUrlResolver;
    private readonly IContentService _contentService;
    private readonly SharedBlocks _sharedBlocks;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly ILogger<RemovedUrls> _logger;

    public RemovedUrls(
        ContentUrlResolver urlResolver,
        AffectedUrlResolver affectedUrlResolver,
        IContentService contentService,
        SharedBlocks sharedBlocks,
        IOptionsMonitor<CloudflareOptions> options,
        ILogger<RemovedUrls> logger)
    {
        _urlResolver = urlResolver;
        _affectedUrlResolver = affectedUrlResolver;
        _contentService = contentService;
        _sharedBlocks = sharedBlocks;
        _options = options;
        _logger = logger;
    }

    public static IEnumerable<string> From(IStatefulNotification notification) =>
        notification.State.TryGetValue(StateKey, out object? urls) && urls is HashSet<string> remembered ? remembered : [];

    public void Remember(IStatefulNotification notification, IEnumerable<IContent> contents, CachePurgeReason reason)
    {
        foreach (IContent content in contents) TryRemember(notification, content, live => live, reason);
    }

    public void RememberUnpublishedCultures(IStatefulNotification notification, IEnumerable<IContent> contents)
    {
        foreach (IContent content in contents.Where(content => content.ContentType.VariesByCulture()))
        {
            TryRemember(
                notification,
                content,
                live => live.Except(content.PublishedCultures, StringComparer.OrdinalIgnoreCase),
                CachePurgeReason.Unpublish);
        }
    }

    // A failure here must not stop the editor's change.
    private void TryRemember(
        IStatefulNotification notification,
        IContent content,
        Func<IReadOnlyCollection<string>, IEnumerable<string>> removedCultures,
        CachePurgeReason reason)
    {
        try
        {
            if (!CachePurgeDispatcher.IsOnSite(content) || _sharedBlocks.Contains(content.Path)) return;

            string[] removed = removedCultures(_urlResolver.GetLiveCultures(content)).ToArray();
            if (removed.Length == 0) return;

            if (!notification.State.TryGetValue(StateKey, out object? state) || state is not HashSet<string> urls)
            {
                notification.State[StateKey] = urls = new HashSet<string>(StringComparer.Ordinal);
            }

            Collect(content, removed, reason, urls);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to look up the addresses that go away with content {ContentId}", content.Id);
        }
    }

    private void Collect(IContent content, string[] removedCultures, CachePurgeReason reason, HashSet<string> urls)
    {
        const int PageSize = 200;

        AddAffected(content, reason, urls);

        // Over the threshold the whole site is purged, so there is no need to look up the rest.
        int threshold = _options.CurrentValue.AffectedUrlThreshold;
        long total = 1;
        for (long page = 0; page * PageSize < total && urls.Count <= threshold; page++)
        {
            IEnumerable<IContent> descendants = _contentService.GetPagedDescendants(content.Id, page, PageSize, out total);
            foreach (IContent descendant in descendants.Where(descendant => LosesAddress(descendant, removedCultures)))
            {
                AddAffected(descendant, reason, urls);
                if (urls.Count > threshold) return;
            }
        }
    }

    // All the addresses of the page, as its language menu links to the one that goes away, and those of the pages that
    // list it.
    private void AddAffected(IContent content, CachePurgeReason reason, HashSet<string> urls)
    {
        urls.UnionWith(_urlResolver.GetLiveUrls(content));
        urls.UnionWith(_affectedUrlResolver.Resolve(content, reason, addressesKnown: true).Urls);
    }

    // Below an invariant page, which has no culture to remove, every address goes away.
    private bool LosesAddress(IContent descendant, string[] removedCultures) =>
        removedCultures.Contains(string.Empty)
        || descendant.PublishedCultures
            .Intersect(removedCultures, StringComparer.OrdinalIgnoreCase)
            .Any(culture => !string.IsNullOrEmpty(_urlResolver.GetContentUrl(descendant, culture)));
}

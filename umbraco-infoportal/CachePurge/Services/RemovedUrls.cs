using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.Services;
using Infoportal.Cms.CachePurge.Models;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// The addresses that go away when a page is deleted, unpublished or moved, for the page and those below it, and those of the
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

    public static RemovedAddresses From(IStatefulNotification notification) =>
        notification.State.TryGetValue(StateKey, out object? state) && state is RemovedAddresses remembered ? remembered : new();

    public void Remember(IStatefulNotification notification, IEnumerable<IContent> contents, CachePurgeReason reason)
    {
        foreach (IContent content in contents)
        {
            TryRemember(notification, content, live => live, (removed, addresses) => Collect(content, removed, reason, addresses));
        }
    }

    // The pages that link to a moved page are not looked up, as a move purges the whole site.
    public void RememberMoved(IStatefulNotification notification, IEnumerable<IContent> contents)
    {
        foreach (IContent content in contents)
        {
            TryRemember(notification, content, live => live, (cultures, addresses) =>
            {
                addresses.Urls.UnionWith(_urlResolver.GetLiveUrls(content));
                AddSection(content, cultures, addresses);
            });
        }
    }

    public void RememberUnpublishedCultures(IStatefulNotification notification, IEnumerable<IContent> contents)
    {
        foreach (IContent content in contents.Where(content => content.ContentType.VariesByCulture()))
        {
            TryRemember(
                notification,
                content,
                live => live.Except(content.PublishedCultures, StringComparer.OrdinalIgnoreCase),
                (removed, addresses) => Collect(content, removed, CachePurgeReason.Unpublish, addresses));
        }
    }

    // A failure here must not stop the editor's change.
    private void TryRemember(
        IStatefulNotification notification,
        IContent content,
        Func<IReadOnlyCollection<string>, IEnumerable<string>> removedCultures,
        Action<string[], RemovedAddresses> collect)
    {
        try
        {
            if (!CachePurgeDispatcher.IsOnSite(content) || _sharedBlocks.Contains(content.Path)) return;

            string[] removed = removedCultures(_urlResolver.GetLiveCultures(content)).ToArray();
            if (removed.Length == 0) return;

            if (!notification.State.TryGetValue(StateKey, out object? state) || state is not RemovedAddresses addresses)
            {
                notification.State[StateKey] = addresses = new RemovedAddresses();
            }

            collect(removed, addresses);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to look up the addresses that go away with content {ContentId}", content.Id);
        }
    }

    // Runs while the editor waits. Looking up every page in the largest section takes up to a minute, so above the
    // threshold the rest of the section is purged by prefix, and pages elsewhere that list those pages expire.
    private void Collect(IContent content, string[] removedCultures, CachePurgeReason reason, RemovedAddresses addresses)
    {
        const int PageSize = 200;
        int threshold = _options.CurrentValue.AffectedUrlThreshold;

        AddAffected(content, reason, addresses);

        long total = 1;
        for (long page = 0; page * PageSize < total; page++)
        {
            IEnumerable<IContent> descendants = _contentService.GetPagedDescendants(content.Id, page, PageSize, out total);
            foreach (IContent descendant in descendants.Where(descendant => LosesAddress(descendant, removedCultures)))
            {
                if (addresses.Urls.Count + addresses.Listings.Count > threshold)
                {
                    AddWholeSection(content, removedCultures, addresses);
                    return;
                }

                AddAffected(descendant, reason, addresses);
            }
        }
    }

    private void AddWholeSection(IContent content, string[] removedCultures, RemovedAddresses addresses)
    {
        AddSection(content, removedCultures, addresses);
        bool staysInOtherLanguages =
            _urlResolver.GetLiveCultures(content).Except(removedCultures, StringComparer.OrdinalIgnoreCase).Any();
        if (staysInOtherLanguages) addresses.SectionsWithLinks.Add(content.Key);
    }

    private void AddSection(IContent content, string[] cultures, RemovedAddresses addresses) =>
        addresses.Prefixes.UnionWith(_urlResolver.GetSectionUrls(content, cultures).Select(FullPurgePlanner.ToPrefix));

    // All the addresses of the page, as its language menu links to the one that goes away, and those of the pages that
    // list it.
    private void AddAffected(IContent content, CachePurgeReason reason, RemovedAddresses addresses)
    {
        addresses.Urls.UnionWith(_urlResolver.GetLiveUrls(content));
        addresses.Listings.UnionWith(_affectedUrlResolver.Resolve(content, reason).Urls);
        addresses.Listings.ExceptWith(addresses.Urls);
    }

    // Below an invariant page, which has no culture to remove, every address goes away.
    private bool LosesAddress(IContent descendant, string[] removedCultures) =>
        removedCultures.Contains(string.Empty)
        || descendant.PublishedCultures
            .Intersect(removedCultures, StringComparer.OrdinalIgnoreCase)
            .Any(culture => !string.IsNullOrEmpty(_urlResolver.GetContentUrl(descendant, culture)));
}

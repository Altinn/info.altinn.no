using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;
using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.NotificationHandlers;

// Umbraco says that content is unpublished before it stops serving it. It stops when it handles the tree change that
// follows, before this handler does. A purge before that would let a visit put the old page back in the cache.
public class CachePurgeOnUnpublishHandler :
    INotificationHandler<ContentUnpublishedNotification>,
    INotificationHandler<ContentTreeChangeNotification>
{
    private readonly CachePurgeDispatcher _dispatcher;
    private readonly RemovedUrls _removedUrls;
    private readonly PendingUnpublishes _pending;

    public CachePurgeOnUnpublishHandler(CachePurgeDispatcher dispatcher, RemovedUrls removedUrls, PendingUnpublishes pending)
    {
        _dispatcher = dispatcher;
        _removedUrls = removedUrls;
        _pending = pending;
    }

    public void Handle(ContentUnpublishedNotification notification)
    {
        // Content that is deleted for good, such as with its document type, gets here without an Unpublishing notification.
        // It is gone from the database, so only what Umbraco has in memory is found, and not the pages below.
        if (RemovedUrls.From(notification).IsEmpty)
        {
            _removedUrls.Remember(notification, notification.UnpublishedEntities, CachePurgeReason.Unpublish);
        }

        RemovedAddresses removed = RemovedUrls.From(notification);
        foreach (IContent content in notification.UnpublishedEntities) _pending.Add(content.Id, removed);
    }

    public void Handle(ContentTreeChangeNotification notification)
    {
        List<IContent> unpublished = [];
        RemovedAddresses removed = new();
        foreach (IContent content in notification.Changes.Select(change => change.Item))
        {
            if (!_pending.TryTake(content.Id, out RemovedAddresses? addresses)) continue;

            unpublished.Add(content);
            removed.Add(addresses);
        }

        if (unpublished.Count > 0) _dispatcher.Dispatch(unpublished, CachePurgeReason.Unpublish, removed);
    }
}

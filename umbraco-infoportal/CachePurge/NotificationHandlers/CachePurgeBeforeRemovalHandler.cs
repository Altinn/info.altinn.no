using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Notifications;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.NotificationHandlers;

public class CachePurgeBeforeRemovalHandler :
    INotificationHandler<ContentPublishingNotification>,
    INotificationHandler<ContentUnpublishingNotification>,
    INotificationHandler<ContentMovingToRecycleBinNotification>
{
    private readonly RemovedUrls _removedUrls;

    public CachePurgeBeforeRemovalHandler(RemovedUrls removedUrls)
    {
        _removedUrls = removedUrls;
    }

    // Umbraco unpublishes a single language by publishing the page without it.
    public void Handle(ContentPublishingNotification notification) =>
        _removedUrls.RememberUnpublishedCultures(notification, notification.PublishedEntities);

    public void Handle(ContentUnpublishingNotification notification) =>
        _removedUrls.Remember(notification, notification.UnpublishedEntities, CachePurgeReason.Unpublish);

    public void Handle(ContentMovingToRecycleBinNotification notification) =>
        _removedUrls.Remember(notification, notification.MoveInfoCollection.Select(move => move.Entity), CachePurgeReason.Trash);
}

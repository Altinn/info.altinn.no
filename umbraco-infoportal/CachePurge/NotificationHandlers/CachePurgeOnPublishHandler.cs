using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Notifications;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.NotificationHandlers;

public class CachePurgeOnPublishHandler :
    INotificationHandler<ContentPublishingNotification>,
    INotificationHandler<ContentPublishedNotification>
{
    private readonly CachePurgeDispatcher _dispatcher;
    private readonly ReturnedUrls _returnedUrls;

    public CachePurgeOnPublishHandler(CachePurgeDispatcher dispatcher, ReturnedUrls returnedUrls)
    {
        _dispatcher = dispatcher;
        _returnedUrls = returnedUrls;
    }

    public void Handle(ContentPublishingNotification notification) => _returnedUrls.Remember(notification.PublishedEntities);

    public void Handle(ContentPublishedNotification notification)
    {
        _dispatcher.Dispatch(
            notification.PublishedEntities,
            CachePurgeReason.Publish,
            RemovedUrls.From(notification),
            _returnedUrls.Find(notification.PublishedEntities));
    }
}

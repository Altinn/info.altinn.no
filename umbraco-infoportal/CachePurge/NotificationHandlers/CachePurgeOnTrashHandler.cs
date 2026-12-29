using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Notifications;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.NotificationHandlers;

public class CachePurgeOnTrashHandler : INotificationHandler<ContentMovedToRecycleBinNotification>
{
    private readonly CachePurgeDispatcher _dispatcher;
    private readonly SharedBlocks _sharedBlocks;

    public CachePurgeOnTrashHandler(CachePurgeDispatcher dispatcher, SharedBlocks sharedBlocks)
    {
        _dispatcher = dispatcher;
        _sharedBlocks = sharedBlocks;
    }

    public void Handle(ContentMovedToRecycleBinNotification notification)
    {
        // The content is in the recycle bin by now, so only its original path tells where it was.
        _dispatcher.Dispatch(
            notification.MoveInfoCollection.Where(m => !_sharedBlocks.Contains(m.OriginalPath)).Select(m => m.Entity),
            CachePurgeReason.Trash,
            RemovedUrls.From(notification));
    }
}

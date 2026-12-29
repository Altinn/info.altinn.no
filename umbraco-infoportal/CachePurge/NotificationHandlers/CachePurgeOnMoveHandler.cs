using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.NotificationHandlers;

public class CachePurgeOnMoveHandler : INotificationHandler<ContentMovedNotification>
{
    private readonly CachePurgeDispatcher _dispatcher;
    private readonly SharedBlocks _sharedBlocks;

    public CachePurgeOnMoveHandler(CachePurgeDispatcher dispatcher, SharedBlocks sharedBlocks)
    {
        _dispatcher = dispatcher;
        _sharedBlocks = sharedBlocks;
    }

    // The whole site, as any page can link to the moved ones. Their old addresses are not in that plan, which is made
    // from the tree after the move.
    public void Handle(ContentMovedNotification notification)
    {
        if (!notification.MoveInfoCollection.Any(MayAffectSite)) return;
        _dispatcher.DispatchMove(notification.MoveInfoCollection.Select(move => move.Entity), RemovedUrls.From(notification));
    }

    private bool MayAffectSite(MoveEventInfo<IContent> move) =>
        CachePurgeDispatcher.IsOnSite(move.Entity) && !_sharedBlocks.ContainsMove(move.OriginalPath, move.Entity.Path);
}

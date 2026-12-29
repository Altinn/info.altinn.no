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

    // v1: a purge of the whole site for moves. Reconstructing pre-move URLs across cultures
    // + descendants is non-trivial in Umbraco 17. Targeted move purging is a v1.1 task.
    public void Handle(ContentMovedNotification notification)
    {
        if (!notification.MoveInfoCollection.Any(MayAffectSite)) return;
        _dispatcher.DispatchPurgeEverything(CachePurgeReason.Move);
    }

    private bool MayAffectSite(MoveEventInfo<IContent> move) =>
        CachePurgeDispatcher.IsOnSite(move.Entity) && !_sharedBlocks.ContainsMove(move.OriginalPath, move.Entity.Path);
}

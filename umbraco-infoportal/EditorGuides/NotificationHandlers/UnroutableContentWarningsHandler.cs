using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;

namespace Infoportal.Cms.EditorGuides.NotificationHandlers;

/// <summary>
/// Runs Umbraco's warning for published content without a URL for everything but the editor guides, which never have
/// one on the site, so that editors are not warned each time they publish a guide.
/// </summary>
public class UnroutableContentWarningsHandler : INotificationAsyncHandler<ContentPublishedNotification>
{
    private readonly AddUnroutableContentWarningsWhenPublishingNotificationHandler _umbracoHandler;

    public UnroutableContentWarningsHandler(AddUnroutableContentWarningsWhenPublishingNotificationHandler umbracoHandler)
        => _umbracoHandler = umbracoHandler;

    /// <summary>
    /// Puts this handler in place of Umbraco's. Leaves Umbraco's in place if it is no longer registered as expected.
    /// </summary>
    public static void ReplaceUmbracoHandler(IServiceCollection services)
    {
        ServiceDescriptor? umbracoRegistration = services.FirstOrDefault(descriptor =>
            descriptor.ServiceType == typeof(INotificationAsyncHandler<ContentPublishedNotification>)
            && descriptor.ImplementationType == typeof(AddUnroutableContentWarningsWhenPublishingNotificationHandler));
        if (umbracoRegistration is null)
        {
            return;
        }

        services.Remove(umbracoRegistration);
        services.AddTransient<AddUnroutableContentWarningsWhenPublishingNotificationHandler>();
        services.AddTransient<INotificationAsyncHandler<ContentPublishedNotification>, UnroutableContentWarningsHandler>();
    }

    public Task HandleAsync(ContentPublishedNotification notification, CancellationToken cancellationToken)
    {
        ContentPublishedNotification? withoutGuides = WithoutEditorGuides(notification);
        return withoutGuides is null ? Task.CompletedTask : _umbracoHandler.HandleAsync(withoutGuides, cancellationToken);
    }

    /// <summary>
    /// The notification for the published content that is not an editor guide, or null when there is none.
    /// </summary>
    public static ContentPublishedNotification? WithoutEditorGuides(ContentPublishedNotification notification)
    {
        IContent[] published = notification.PublishedEntities.ToArray();
        IContent[] onSite = published.Where(content => !EditorGuideContentTypes.Contains(content.ContentType.Alias)).ToArray();
        if (onSite.Length == 0)
        {
            return null;
        }

        return onSite.Length == published.Length
            ? notification
            : new ContentPublishedNotification(onSite, notification.Messages, notification.IncludeDescendants);
    }
}

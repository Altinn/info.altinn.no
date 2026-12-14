using Infoportal.Cms.EditorGuides;
using Infoportal.Cms.EditorGuides.NotificationHandlers;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.EditorGuides;

public class UnroutableContentWarningsHandlerTests
{
    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(new DefaultShortStringHelperConfig());

    [Fact]
    public void Publishing_only_guides_skips_the_warning()
    {
        var notification = Published(Content(EditorGuideContentTypes.Folder), Content(EditorGuideContentTypes.Guide));

        Assert.Null(UnroutableContentWarningsHandler.WithoutEditorGuides(notification));
    }

    [Fact]
    public void Publishing_pages_and_guides_keeps_the_warning_for_the_pages()
    {
        IContent page = Content("articlePage");
        var notification = Published(Content(EditorGuideContentTypes.Guide), page);

        ContentPublishedNotification? withoutGuides = UnroutableContentWarningsHandler.WithoutEditorGuides(notification);

        Assert.NotNull(withoutGuides);
        Assert.Equal([page], withoutGuides.PublishedEntities);
        Assert.Same(notification.Messages, withoutGuides.Messages);
    }

    [Fact]
    public void Publishing_only_pages_passes_the_notification_on_as_it_is()
    {
        var notification = Published(Content("articlePage"));

        Assert.Same(notification, UnroutableContentWarningsHandler.WithoutEditorGuides(notification));
    }

    [Fact]
    public void The_handler_takes_the_place_of_umbracos()
    {
        var services = new ServiceCollection();
        services.AddTransient<
            INotificationAsyncHandler<ContentPublishedNotification>,
            AddUnroutableContentWarningsWhenPublishingNotificationHandler>();

        UnroutableContentWarningsHandler.ReplaceUmbracoHandler(services);

        Assert.Equal(
            [typeof(UnroutableContentWarningsHandler)],
            HandlersOf<ContentPublishedNotification>(services));
        Assert.Contains(services, d => d.ServiceType == typeof(AddUnroutableContentWarningsWhenPublishingNotificationHandler));
    }

    [Fact]
    public void Umbracos_handler_is_kept_when_it_is_not_registered_as_expected()
    {
        var services = new ServiceCollection();

        UnroutableContentWarningsHandler.ReplaceUmbracoHandler(services);

        Assert.Empty(services);
    }

    private static IEnumerable<Type?> HandlersOf<TNotification>(IServiceCollection services)
        where TNotification : INotification
        => services
            .Where(d => d.ServiceType == typeof(INotificationAsyncHandler<TNotification>))
            .Select(d => d.ImplementationType);

    private static ContentPublishedNotification Published(params IContent[] content)
        => new(content, new EventMessages());

    private static IContent Content(string contentTypeAlias)
        => new Content("Test", -1, new ContentType(ShortStringHelper, -1) { Alias = contentTypeAlias });
}

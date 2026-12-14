using Infoportal.Cms.EditorGuides.NotificationHandlers;
using Infoportal.Cms.EditorGuides.Services;
using Umbraco.Cms.Core.Composing;

namespace Infoportal.Cms.EditorGuides;

public class EditorGuidesComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.AddScoped<EditorGuideReader>();
        UnroutableContentWarningsHandler.ReplaceUmbracoHandler(builder.Services);
    }
}

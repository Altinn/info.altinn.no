using Infoportal.Cms.EditorGuides.Services;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Web.Common.ApplicationBuilder;

namespace Infoportal.Cms.EditorGuides;

public class EditorGuidesComposer : IComposer
{
    private const string ScriptsPath = "/App_Plugins/EditorGuides";

    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.AddScoped<EditorGuideReader>();

        // App_Plugins is served without Cache-Control, and Umbraco adds its cache buster only to the scripts the
        // manifest names, not to the modules they import. Browsers would otherwise mix old and new modules after a
        // deploy, and fail on an import that the old module does not have.
        builder.Services.Configure<UmbracoPipelineOptions>(options =>
        {
            options.AddFilter(new UmbracoPipelineFilter("EditorGuidesScripts")
            {
                PrePipeline = app => app.Use(async (context, next) =>
                {
                    if (context.Request.Path.StartsWithSegments(ScriptsPath, StringComparison.OrdinalIgnoreCase))
                    {
                        context.Response.OnStarting(() =>
                        {
                            context.Response.Headers.CacheControl = "no-cache";
                            return Task.CompletedTask;
                        });
                    }

                    await next();
                }),
            });
        });
    }
}

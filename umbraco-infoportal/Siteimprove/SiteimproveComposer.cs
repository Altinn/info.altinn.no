using Infoportal.Cms.Siteimprove.Services;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Web.Common.ApplicationBuilder;

namespace Infoportal.Cms.Siteimprove;

public class SiteimproveComposer : IComposer
{
    private const string ScriptsPath = "/App_Plugins/Siteimprove";

    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.Configure<SiteimproveOptions>(builder.Config.GetSection(SiteimproveOptions.SectionName));
        builder.Services.AddTransient<SiteimprovePageUrlService>();

        // App_Plugins is served without Cache-Control, so browsers keep using a cached script for hours after a
        // deploy, judging by its age alone. These scripts must be revalidated, as an old one can break the
        // Siteimprove sign-in.
        builder.Services.Configure<UmbracoPipelineOptions>(options =>
        {
            options.AddFilter(new UmbracoPipelineFilter("SiteimproveScripts")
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

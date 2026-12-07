using Infoportal.Cms.Siteimprove.Services;
using Umbraco.Cms.Core.Composing;

namespace Infoportal.Cms.Siteimprove;

public class SiteimproveComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.Configure<SiteimproveOptions>(builder.Config.GetSection(SiteimproveOptions.SectionName));
        builder.Services.AddTransient<SiteimprovePageUrlService>();
    }
}

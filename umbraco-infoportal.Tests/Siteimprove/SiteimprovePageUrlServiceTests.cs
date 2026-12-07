using Infoportal.Cms.Siteimprove.Services;

namespace Infoportal.Cms.Tests.Siteimprove;

public class SiteimprovePageUrlServiceTests
{
    private const string Site = "https://info.altinn.no";

    [Theory]
    [InlineData("/starte-og-drive/", "https://info.altinn.no/starte-og-drive/")]
    [InlineData("/en/start-and-run/", "https://info.altinn.no/en/start-and-run/")]
    [InlineData("/skjemaoversikt/?side=2", "https://info.altinn.no/skjemaoversikt/?side=2")]
    public void Relative_url_is_put_on_the_public_site(string umbracoUrl, string expected)
        => Assert.Equal(expected, SiteimprovePageUrlService.ToPublicUrl(Site, umbracoUrl));

    [Fact]
    public void Absolute_url_keeps_its_path_but_gets_the_public_site()
        => Assert.Equal(
            "https://info.altinn.no/nn/starte-og-drive/",
            SiteimprovePageUrlService.ToPublicUrl(Site, "https://cms.altinn.info/nn/starte-og-drive/"));

    [Fact]
    public void Public_url_with_trailing_slash_gives_no_double_slash()
        => Assert.Equal(
            "https://info.altinn.no/starte-og-drive/",
            SiteimprovePageUrlService.ToPublicUrl(Site + "/", "/starte-og-drive/"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("#")]
    public void Page_without_url_has_no_public_url(string? umbracoUrl)
        => Assert.Null(SiteimprovePageUrlService.ToPublicUrl(Site, umbracoUrl));

    [Theory]
    [InlineData("")]
    [InlineData("info.altinn.no")]
    [InlineData("ftp://info.altinn.no")]
    public void Unusable_public_url_gives_no_url(string publicUrl)
        => Assert.Null(SiteimprovePageUrlService.ToPublicUrl(publicUrl, "/starte-og-drive/"));

    [Theory]
    [InlineData("at22")]
    [InlineData("tt02")]
    [InlineData("")]
    public void Outside_prod_the_findings_are_marked_as_from_the_public_site(string environmentName)
        => Assert.Equal("info.altinn.no", SiteimprovePageUrlService.SourceHostOutsideProd(Site, environmentName));

    [Fact]
    public void In_prod_the_findings_are_not_marked()
        => Assert.Null(SiteimprovePageUrlService.SourceHostOutsideProd(Site, "prod"));
}

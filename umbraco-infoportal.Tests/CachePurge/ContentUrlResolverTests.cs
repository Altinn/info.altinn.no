using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

public class ContentUrlResolverTests
{
    [Theory]
    [InlineData(new[] { "nb" }, new[] { "https://site.example/nn/skjema/a/", "https://site.example/en/skjema/a/" })]
    [InlineData(new[] { "nb", "nn" }, new[] { "https://site.example/en/skjema/a/" })]
    [InlineData(new[] { "nb", "NN", "en" }, new string[0])]
    public void A_page_falls_back_to_bokmal_in_the_languages_it_lacks(string[] published, string[] expected)
    {
        Assert.Equal(expected, ContentUrlResolver.FallbackUrls("https://site.example/skjema/a/", "https://site.example", published));
    }

    [Theory]
    [InlineData("https://site.example")]
    [InlineData("https://site.example/")]
    public void The_start_page_falls_back_to_the_language_root(string siteBaseUrl)
    {
        Assert.Equal(
            ["https://site.example/nn/", "https://site.example/en/"],
            ContentUrlResolver.FallbackUrls("https://site.example/", siteBaseUrl, ["nb"]));
    }
}

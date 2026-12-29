using Infoportal.Cms.CachePurge;
using Infoportal.Cms.CachePurge.Services;
using Infoportal.Cms.Hosting.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.CachePurge;

public class ContentUrlResolverTests
{
    private const string Site = "https://site.example";

    [Theory]
    [InlineData("nb", "/a/ /nn/a/ /en/a/")]
    [InlineData("nb,en", "/a/ /nn/a/ /en/a-en/")]
    [InlineData("nb,NN,en", "/a/ /nn/a-nn/ /en/a-en/")]
    [InlineData("nn", "/nn/a-nn/")]
    [InlineData("en", "/en/a-en/")]
    [InlineData("", "/invariant/")]
    public void A_page_also_has_addresses_in_the_languages_that_fall_back_to_bokmal(string published, string expected)
    {
        AssertUrls(expected, Site, published, new()
        {
            ["nb"] = "/a/", ["nn"] = "/nn/a-nn/", ["en"] = "/en/a-en/", [""] = "/invariant/",
        });
    }

    [Theory]
    [InlineData(Site)]
    [InlineData(Site + "/")]
    public void The_start_page_falls_back_to_the_language_root(string siteBaseUrl)
    {
        AssertUrls("/ /nn/ /en/", siteBaseUrl, "nb", new() { ["nb"] = "/" });
    }

    [Fact]
    public void A_page_published_in_a_language_without_an_address_there_falls_back()
    {
        AssertUrls("/a/ /nn/a/ /en/a/", Site, "nb,en", new() { ["nb"] = "/a/" });
    }

    [Fact]
    public void A_page_without_a_bokmal_address_has_no_fallback()
    {
        AssertUrls("", Site, "nb", []);
    }

    [Theory]
    [InlineData("nb", "/a/ /nn/a/ /en/a/")]
    [InlineData("nb,nn,en", "/a/ /nn/a-nn/ /en/a-en/ /nn/a/ /en/a/")]
    [InlineData("en", "/en/a-en/")]
    public void A_purge_by_prefix_always_covers_the_addresses_that_fall_back_to_bokmal(string published, string expected)
    {
        Dictionary<string, string> all = new() { ["nb"] = "/a/", ["nn"] = "/nn/a-nn/", ["en"] = "/en/a-en/" };
        var urls = published.Split(',').ToDictionary(culture => culture, culture => Site + all[culture]);

        Assert.Equal(expected.Split(' ').Select(path => Site + path), ContentUrlResolver.WithFallbackUrls(urls, Site));
    }

    private static void AssertUrls(string expectedPaths, string siteBaseUrl, string published, Dictionary<string, string> paths)
    {
        var type = new ContentType(new DefaultShortStringHelper(new DefaultShortStringHelperConfig()), -1) { Alias = "articlePage" };
        var cultures = new ContentCultureInfosCollection();
        foreach (string culture in published.Split(',', StringSplitOptions.RemoveEmptyEntries))
        {
            cultures.AddOrUpdate(culture, "Test", DateTime.UtcNow);
        }

        var content = new Content("Test", -1, type) { PublishCultureInfos = cultures };

        Assert.Equal(
            expectedPaths.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(path => Site + path).Order(),
            new FixedUrls(siteBaseUrl, paths).GetUrlsForAllCultures(content).Order());
    }

    // Looking up an address needs a running Umbraco.
    private sealed class FixedUrls(string siteBaseUrl, Dictionary<string, string> paths) : ContentUrlResolver(
        null!, new SiteOptions(siteBaseUrl), new EnvironmentResolver(Configuration), NullLogger<ContentUrlResolver>.Instance)
    {
        private static readonly IConfiguration Configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new("Umbraco:CMS:Security:BackOfficeHost", "http://cms.local.altinn.localhost:43450")])
            .Build();

        public override string? GetContentUrl(IContent content, string culture) =>
            paths.TryGetValue(culture.ToLowerInvariant(), out string? path) ? CombineUrl(GetSiteBaseUrl(), path) : null;
    }

    private sealed class SiteOptions(string siteBaseUrl) : IOptionsMonitor<CloudflareOptions>
    {
        public CloudflareOptions CurrentValue { get; } = new() { SiteBaseUrls = new() { ["local"] = siteBaseUrl } };

        public CloudflareOptions Get(string? name) => CurrentValue;

        public IDisposable? OnChange(Action<CloudflareOptions, string?> listener) => null;
    }
}

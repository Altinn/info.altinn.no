using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

public class FullPurgePlannerTests
{
    private const string Site = "https://info.example.test";

    [Fact]
    public void A_site_that_fits_in_one_step_is_purged_by_its_root_prefixes()
    {
        SiteNode root = Page(["/", "/nn/"], pageCount: 10);

        IReadOnlyList<PurgeStep> steps = FullPurgePlanner.BuildSteps([root], maxPagesPerStep: 100, extraUrls: []);

        PurgeStep step = Assert.Single(steps);
        Assert.Equal(["info.example.test/", "info.example.test/nn/"], step.Prefixes);
    }

    [Fact]
    public void A_large_site_is_split_into_sections_and_its_root_is_purged_last_with_the_extra_urls()
    {
        SiteNode root = Page(["/", "/en/"], pageCount: 201,
            Page(["/skjemaoversikt/", "/en/forms-overview/"], pageCount: 100),
            Page(["/starte-og-drive/", "/en/start-and-run-business/"], pageCount: 100));

        IReadOnlyList<PurgeStep> steps =
            FullPurgePlanner.BuildSteps([root], maxPagesPerStep: 100, extraUrls: [$"{Site}/sitemap.xml"]);

        Assert.Equal(3, steps.Count);
        Assert.Equal(["info.example.test/skjemaoversikt/", "info.example.test/en/forms-overview/"], steps[0].Prefixes);
        Assert.Equal(
            ["info.example.test/starte-og-drive/", "info.example.test/en/start-and-run-business/"], steps[1].Prefixes);
        Assert.Empty(steps[2].Prefixes);
        Assert.Equal([$"{Site}/sitemap.xml", $"{Site}/", $"{Site}/en/"], steps[2].Urls);
    }

    [Fact]
    public void The_search_pages_are_purged_by_prefix_in_the_last_step()
    {
        IReadOnlyList<PurgeStep> steps = FullPurgePlanner.BuildSteps(
            [Page(["/a/"], pageCount: 1)], maxPagesPerStep: 100, extraUrls: [], extraPrefixes: ["info.example.test/sok/"]);

        Assert.Equal(["info.example.test/sok/"], steps[^1].Prefixes);
    }

    [Fact]
    public void A_section_is_also_purged_by_its_own_url_which_its_prefix_does_not_match()
    {
        SiteNode root = Page(["/"], pageCount: 3, Page(["/hjelp"], pageCount: 2));

        IReadOnlyList<PurgeStep> steps = FullPurgePlanner.BuildSteps([root], maxPagesPerStep: 2, extraUrls: []);

        Assert.Equal(["info.example.test/hjelp/"], steps[0].Prefixes);
        Assert.Equal([$"{Site}/hjelp"], steps[0].Urls);
    }

    [Fact]
    public void Small_sections_share_a_step_up_to_the_page_limit()
    {
        SiteNode root = Page(["/"], pageCount: 100,
            Page(["/a/"], pageCount: 30),
            Page(["/b/"], pageCount: 30),
            Page(["/c/"], pageCount: 30));

        IReadOnlyList<PurgeStep> steps = FullPurgePlanner.BuildSteps([root], maxPagesPerStep: 60, extraUrls: []);

        Assert.Equal(["info.example.test/a/", "info.example.test/b/"], steps[0].Prefixes);
        Assert.Equal(["info.example.test/c/"], steps[1].Prefixes);
    }

    [Fact]
    public void A_section_over_the_limit_is_split_on_its_children()
    {
        SiteNode root = Page(["/"], pageCount: 202,
            Page(["/skjemaoversikt/"], pageCount: 201,
                Page(["/skjemaoversikt/a/"], pageCount: 100),
                Page(["/skjemaoversikt/b/"], pageCount: 100)));

        IReadOnlyList<PurgeStep> steps = FullPurgePlanner.BuildSteps([root], maxPagesPerStep: 100, extraUrls: []);

        Assert.Equal(["info.example.test/skjemaoversikt/a/"], steps[0].Prefixes);
        Assert.Equal(["info.example.test/skjemaoversikt/b/"], steps[1].Prefixes);
        Assert.Equal([$"{Site}/", $"{Site}/skjemaoversikt/"], steps[2].Urls);
    }

    [Fact]
    public void Pages_without_a_url_are_planned_through_their_children()
    {
        SiteNode container = Page([], pageCount: 3, Page(["/tema/a/"], pageCount: 1), Page(["/tema/b/"], pageCount: 1));

        IReadOnlyList<PurgeStep> steps = FullPurgePlanner.BuildSteps([container], maxPagesPerStep: 100, extraUrls: []);

        PurgeStep step = Assert.Single(steps);
        Assert.Equal(["info.example.test/tema/a/", "info.example.test/tema/b/"], step.Prefixes);
    }

    private static SiteNode Page(string[] paths, int pageCount, params SiteNode[] children) =>
        new(paths.Select(path => Site + path).ToArray(), pageCount, () => children);
}

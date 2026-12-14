using Infoportal.Cms.EditorGuides.Models;
using Infoportal.Cms.EditorGuides.Services;

namespace Infoportal.Cms.Tests.EditorGuides;

public class EditorGuideAudienceResolverTests
{
    [Fact]
    public void Service_catalogue_groups_see_the_service_catalogue_guides()
        => Assert.Equal(
            [EditorGuideAudience.ServiceCatalogue],
            EditorGuideAudienceResolver.Resolve(["tjenesterSkatteetaten", "tjenesterBrreg"]));

    [Fact]
    public void Editors_see_the_internal_guides()
        => Assert.Equal([EditorGuideAudience.InternalEditors], EditorGuideAudienceResolver.Resolve(["editor"]));

    [Fact]
    public void Administrators_see_all_guides()
        => Assert.Equal(
            new HashSet<string> { EditorGuideAudience.ServiceCatalogue, EditorGuideAudience.InternalEditors },
            EditorGuideAudienceResolver.Resolve(["admin"]));

    [Fact]
    public void A_user_in_both_kinds_of_group_sees_both_audiences()
        => Assert.Equal(
            new HashSet<string> { EditorGuideAudience.ServiceCatalogue, EditorGuideAudience.InternalEditors },
            EditorGuideAudienceResolver.Resolve(["editor", "tjenesterNav"]));

    [Theory]
    [InlineData("servicedesk")]
    [InlineData("beredskapsvakt")]
    [InlineData("writer")]
    public void Other_groups_see_no_guides(string group)
        => Assert.Empty(EditorGuideAudienceResolver.Resolve([group]));
}

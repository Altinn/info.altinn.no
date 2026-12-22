using Infoportal.Cms.Authentication.Services;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Configuration.Models;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.Authentication;

public class ServiceOwnerUserGroupTemplateTests
{
    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(Options.Create(new RequestHandlerSettings()));

    [Fact]
    public void Group_is_named_after_the_acronym_and_starts_at_the_service_owner_page()
    {
        var group = ServiceOwnerUserGroupTemplate.Create(ShortStringHelper, "brg", 9518, "Brønnøysundregistrene");

        Assert.Equal("tjenesterBrg", group.Alias);
        Assert.Equal("Tjenester BRG", group.Name);
        Assert.Equal("Redaktørgruppe Brønnøysundregistrene", group.Description);
        Assert.Equal("icon-users", group.Icon);
        Assert.Equal(9518, group.StartContentId);
        Assert.Equal(-1, group.StartMediaId);
        Assert.True(group.HasAccessToAllLanguages);
    }

    [Fact]
    public void Group_can_edit_and_publish_content_and_use_media_but_not_set_domains()
    {
        var group = ServiceOwnerUserGroupTemplate.Create(ShortStringHelper, "nfk", 12247, "Nordre Follo kommune");

        Assert.Equal(["content", "media"], group.AllowedSections);
        Assert.Contains("Umb.Document.Publish", group.Permissions);
        Assert.Contains("Umb.Document.PropertyValue.Write", group.Permissions);
        Assert.DoesNotContain("Umb.Document.CultureAndHostnames", group.Permissions);
        Assert.Equal(15, group.Permissions.Count);
        Assert.Empty(group.GranularPermissions);
    }

    [Fact]
    public void A_page_without_a_name_gives_the_acronym_in_the_description()
    {
        var group = ServiceOwnerUserGroupTemplate.Create(ShortStringHelper, "elh", 12485, string.Empty);

        Assert.Equal("Redaktørgruppe ELH", group.Description);
    }
}

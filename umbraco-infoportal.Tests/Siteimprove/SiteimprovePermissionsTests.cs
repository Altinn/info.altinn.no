using Infoportal.Cms.Siteimprove;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Models.Membership.Permissions;

namespace Infoportal.Cms.Tests.Siteimprove;

public class SiteimprovePermissionsTests
{
    [Fact]
    public void A_group_with_the_permission_allows_the_assistant()
        => Assert.True(SiteimprovePermissions.AllowsContentAssistant(
            [Group("writer", "Umb.Document.Read"), Group("editor", "Umb.Document.Read", SiteimprovePermissions.ContentAssistant)]));

    [Fact]
    public void Groups_without_the_permission_do_not_allow_the_assistant()
        => Assert.False(SiteimprovePermissions.AllowsContentAssistant(
            [Group("writer", "Umb.Document.Read"), Group("admin", "Umb.Document.Read", "Umb.Document.Publish")]));

    [Fact]
    public void A_user_without_groups_is_not_allowed_the_assistant()
        => Assert.False(SiteimprovePermissions.AllowsContentAssistant([]));

    private static IReadOnlyUserGroup Group(string alias, params string[] permissions)
        => new ReadOnlyUserGroup(
            1, Guid.NewGuid(), alias, null, null, null, null, null, alias, [], ["content"],
            new HashSet<string>(permissions), new HashSet<IGranularPermission>(), true);
}

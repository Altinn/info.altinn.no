using Umbraco.Cms.Core.Models.Membership;

namespace Infoportal.Cms.Siteimprove;

public static class SiteimprovePermissions
{
    /// <summary>The verb of the user group permission that App_Plugins/Siteimprove/umbraco-package.json adds.</summary>
    public const string ContentAssistant = "Infoportal.Siteimprove.ContentAssistant";

    /// <summary>
    /// Whether one of the groups has the permission among its default permissions. Granular permissions on single
    /// documents are left out, so that the assistant is the same on every page.
    /// </summary>
    public static bool AllowsContentAssistant(IEnumerable<IReadOnlyUserGroup> groups)
        => groups.Any(group => group.Permissions.Contains(ContentAssistant));
}

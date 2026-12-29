using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// The user group of a service owner's editors: content and media, with all they need to edit and publish the pages
/// under the service owner's page in Skjemaoversikt, as the groups made by hand before were set up.
/// </summary>
public static class ServiceOwnerUserGroupTemplate
{
    public static readonly IReadOnlySet<string> Permissions = new HashSet<string>(StringComparer.Ordinal)
    {
        "Umb.Document.Read",
        "Umb.Document.Create",
        "Umb.Document.CreateBlueprint",
        "Umb.Document.Update",
        "Umb.Document.Delete",
        "Umb.Document.Duplicate",
        "Umb.Document.Move",
        "Umb.Document.Sort",
        "Umb.Document.Publish",
        "Umb.Document.Unpublish",
        "Umb.Document.Rollback",
        "Umb.Document.Notifications",
        "Umb.Document.PublicAccess",
        "Umb.Document.PropertyValue.Read",
        "Umb.Document.PropertyValue.Write",
    };

    public static readonly IReadOnlyList<string> Sections = ["content", "media"];

    public static IUserGroup Create(
        IShortStringHelper shortStringHelper,
        string acronym,
        int providerPageId,
        string providerName)
    {
        var group = new UserGroup(shortStringHelper)
        {
            Alias = EntraAppRoles.ServiceOwnerUserGroupAlias(acronym),
            Name = "Tjenester " + acronym.ToUpperInvariant(),
            Description = "Redaktørgruppe " + (string.IsNullOrWhiteSpace(providerName) ? acronym.ToUpperInvariant() : providerName),
            Icon = "icon-users",
            HasAccessToAllLanguages = true,
            StartContentId = providerPageId,
            StartMediaId = Constants.System.Root,
            Permissions = new HashSet<string>(Permissions),
        };

        foreach (var section in Sections)
        {
            group.AddAllowedSection(section);
        }

        return group;
    }
}

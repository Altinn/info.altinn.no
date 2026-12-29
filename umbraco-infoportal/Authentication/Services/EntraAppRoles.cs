using System.Security.Claims;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// Maps the Entra app roles <c>umbraco-&lt;name&gt;</c> to Umbraco user groups. The fixed roles map to groups of their
/// own, and any other name is a service owner's acronym, which maps to the group <c>tjenester&lt;Name&gt;</c>.
/// </summary>
public static class EntraAppRoles
{
    private const string RolePrefix = "umbraco-";
    private const string ServiceOwnerGroupPrefix = "tjenester";

    private static readonly Dictionary<string, string> FixedRoleGroups = new(StringComparer.Ordinal)
    {
        ["redaktor"] = "editor",
        ["admin"] = "admin",
        ["beredskapsvakt"] = "beredskapsvakt",
        ["servicedesk"] = "servicedesk",
    };

    public static IReadOnlyList<string> UserGroupAliases(ClaimsPrincipal principal) =>
        RoleNames(principal).Select(UserGroupAlias).ToList();

    /// <summary>The acronyms of the service owners whose roles the user has, such as <c>brg</c> for <c>umbraco-brg</c>.</summary>
    public static IReadOnlyList<string> ServiceOwnerAcronyms(ClaimsPrincipal principal) =>
        RoleNames(principal).Where(name => !FixedRoleGroups.ContainsKey(name)).ToList();

    public static string ServiceOwnerUserGroupAlias(string acronym) =>
        ServiceOwnerGroupPrefix + char.ToUpperInvariant(acronym[0]) + acronym[1..];

    private static string UserGroupAlias(string roleName) =>
        FixedRoleGroups.TryGetValue(roleName, out var alias) ? alias : ServiceOwnerUserGroupAlias(roleName);

    private static IEnumerable<string> RoleNames(ClaimsPrincipal principal) =>
        principal.FindAll(ClaimTypes.Role)
            .Select(claim => claim.Value)
            .Where(role => role.StartsWith(RolePrefix, StringComparison.Ordinal) && role.Length > RolePrefix.Length)
            .Select(role => role[RolePrefix.Length..]);
}

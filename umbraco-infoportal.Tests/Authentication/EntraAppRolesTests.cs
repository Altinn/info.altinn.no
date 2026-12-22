using System.Security.Claims;
using Infoportal.Cms.Authentication.Services;

namespace Infoportal.Cms.Tests.Authentication;

public class EntraAppRolesTests
{
    private static ClaimsPrincipal WithRoles(params string[] roles) =>
        new(new ClaimsIdentity(roles.Select(role => new Claim(ClaimTypes.Role, role)), "test"));

    [Fact]
    public void Fixed_roles_map_to_their_groups_and_other_roles_to_service_owner_groups()
    {
        var principal = WithRoles("umbraco-redaktor", "umbraco-admin", "umbraco-beredskapsvakt", "umbraco-servicedesk", "umbraco-brg");

        Assert.Equal(
            ["editor", "admin", "beredskapsvakt", "servicedesk", "tjenesterBrg"],
            EntraAppRoles.UserGroupAliases(principal));
    }

    [Fact]
    public void Only_service_owner_roles_give_acronyms()
    {
        var principal = WithRoles("umbraco-redaktor", "umbraco-admin", "umbraco-nfk", "umbraco-k3030");

        Assert.Equal(["nfk", "k3030"], EntraAppRoles.ServiceOwnerAcronyms(principal));
    }

    [Theory]
    [InlineData("other-role")]
    [InlineData("umbraco-")]
    [InlineData("Umbraco-brg")]
    public void Roles_that_are_not_umbraco_roles_are_ignored(string role)
    {
        var principal = WithRoles(role);

        Assert.Empty(EntraAppRoles.UserGroupAliases(principal));
        Assert.Empty(EntraAppRoles.ServiceOwnerAcronyms(principal));
    }
}

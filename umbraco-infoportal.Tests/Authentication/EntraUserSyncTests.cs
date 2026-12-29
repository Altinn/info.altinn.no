using System.Security.Claims;
using Infoportal.Cms.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using Umbraco.Cms.Api.Management.Security;
using Umbraco.Cms.Core.Configuration.Models;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.Tests.Authentication;

public class EntraUserSyncTests
{
    private readonly IUserGroupService _userGroups = Substitute.For<IUserGroupService>();
    private readonly ListLogger<MicrosoftEntraIdBackOfficeExternalLoginProviderOptions> _logger = new();
    private readonly BackOfficeIdentityUser _user =
        BackOfficeIdentityUser.CreateNew(new GlobalSettings(), "editor@example.test", "editor@example.test", "nb", "Old name");

    public EntraUserSyncTests()
    {
        _userGroups.GetAsync(Arg.Any<string[]>())
            .Returns(call => call.Arg<string[]>().Where(alias => alias is "editor" or "tjenesterBrg").Select(Group));
    }

    private static IUserGroup Group(string alias)
    {
        var group = Substitute.For<IUserGroup>();
        group.Alias.Returns(alias);
        return group;
    }

    private bool SignIn(params string[] roles)
    {
        var options = new BackOfficeExternalLoginProviderOptions();
        new MicrosoftEntraIdBackOfficeExternalLoginProviderOptions(
            new ServiceCollection().AddSingleton(_userGroups).BuildServiceProvider(), _logger).Configure(options);
        var claims = roles.Select(role => new Claim(ClaimTypes.Role, role)).Append(new Claim("name", "New name"));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "test"));
        return options.AutoLinkOptions.OnExternalLogin!(_user, new ExternalLoginInfo(principal, "entra", "entra-subject", "Entra"));
    }

    private IEnumerable<string?> Roles => _user.Roles.Select(role => role.RoleId);

    [Fact]
    public void A_user_gets_the_groups_that_exist_and_their_name()
    {
        Assert.True(SignIn("umbraco-redaktor", "umbraco-brg", "umbraco-nope"));

        Assert.Equal(["editor", "tjenesterBrg"], Roles.Order());
        Assert.Equal("New name", _user.Name);
    }

    [Fact]
    public void A_user_whose_groups_do_not_exist_is_refused()
    {
        Assert.False(SignIn("umbraco-nope", "umbraco-other"));

        Assert.Empty(Roles);
        var message = Assert.Single(_logger.Entries).Message;
        Assert.Contains("tjenesterNope", message);
        Assert.Contains("entra-subject", message);
    }

    [Fact]
    public void A_user_without_umbraco_roles_is_refused_without_looking_up_groups()
    {
        Assert.False(SignIn("other-role"));

        _userGroups.DidNotReceiveWithAnyArgs().GetAsync(default(string[])!);
    }
}

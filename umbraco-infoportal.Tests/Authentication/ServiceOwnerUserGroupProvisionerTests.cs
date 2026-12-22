using System.Security.Claims;
using Infoportal.Cms.Authentication.Models;
using Infoportal.Cms.Authentication.Services;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Configuration.Models;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.OperationStatus;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.Authentication;

public class ServiceOwnerUserGroupProvisionerTests
{
    private static readonly ServiceOwnerPage Brg = new(9518, Guid.NewGuid(), "Brønnøysundregistrene", "brg");
    private static readonly ServiceOwnerPage Elhub = new(12485, Guid.NewGuid(), "Elhub", "ELH");

    private readonly IUserGroupService _userGroups = Substitute.For<IUserGroupService>();
    private readonly IServiceOwnerPageReader _pages = Substitute.For<IServiceOwnerPageReader>();
    private readonly ListLogger<ServiceOwnerUserGroupProvisioner> _logger = new();
    private readonly ServiceOwnerUserGroupProvisioner _provisioner;

    public ServiceOwnerUserGroupProvisionerTests()
    {
        _userGroups.CreateAsync(Arg.Any<IUserGroup>(), Arg.Any<Guid>(), Arg.Any<Guid[]?>())
            .Returns(call => Attempt.SucceedWithStatus(UserGroupOperationStatus.Success, call.Arg<IUserGroup>()));
        _userGroups.GetAsync(Arg.Any<string>()).Returns((IUserGroup?)null);
        _pages.ReadPublishedAsync().Returns([Brg, Elhub]);
        _provisioner = new ServiceOwnerUserGroupProvisioner(
            _userGroups,
            _pages,
            new DefaultShortStringHelper(Options.Create(new RequestHandlerSettings())),
            _logger);
    }

    private static ClaimsPrincipal WithRoles(params string[] roles) =>
        new(new ClaimsIdentity(roles.Select(role => new Claim(ClaimTypes.Role, role)), "test"));

    private void GroupExists(string alias) =>
        _userGroups.GetAsync(alias).Returns(Substitute.For<IUserGroup>());

    [Fact]
    public async Task A_missing_group_is_created_as_the_super_user_at_the_page_with_the_acronym_in_any_case()
    {
        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-elh"));

        await _userGroups.Received(1).CreateAsync(
            Arg.Is<IUserGroup>(g => g.Alias == "tjenesterElh" && g.StartContentId == Elhub.Id && g.Description == "Redaktørgruppe Elhub"),
            Constants.Security.SuperUserKey,
            Arg.Any<Guid[]?>());
        Assert.Single(_logger.At(LogLevel.Information));
    }

    [Fact]
    public async Task An_existing_group_is_left_as_it_is()
    {
        GroupExists("tjenesterBrg");

        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-brg"));

        await _pages.DidNotReceive().ReadPublishedAsync();
        await _userGroups.DidNotReceiveWithAnyArgs().CreateAsync(default!, default);
    }

    [Fact]
    public async Task Fixed_roles_create_no_groups()
    {
        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-redaktor", "umbraco-admin", "umbraco-servicedesk"));

        await _userGroups.DidNotReceiveWithAnyArgs().GetAsync(default(string)!);
        await _userGroups.DidNotReceiveWithAnyArgs().CreateAsync(default!, default);
    }

    [Fact]
    public async Task No_page_with_the_acronym_warns_once_and_creates_nothing()
    {
        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-nope"));
        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-nope"));

        await _userGroups.DidNotReceiveWithAnyArgs().CreateAsync(default!, default);
        Assert.Contains("found 0", Assert.Single(_logger.At(LogLevel.Warning)));
    }

    [Fact]
    public async Task Two_pages_with_the_acronym_warn_and_create_nothing()
    {
        _pages.ReadPublishedAsync().Returns([Brg, Brg with { Id = 1, Key = Guid.NewGuid(), Name = "Draft taken over" }]);

        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-brg"));

        await _userGroups.DidNotReceiveWithAnyArgs().CreateAsync(default!, default);
        Assert.Contains("found 2", Assert.Single(_logger.At(LogLevel.Warning)));
    }

    [Fact]
    public async Task A_failed_creation_is_logged_as_an_error_and_does_not_stop_the_sign_in()
    {
        _userGroups.CreateAsync(Arg.Any<IUserGroup>(), Arg.Any<Guid>(), Arg.Any<Guid[]?>())
            .ThrowsAsync(new InvalidOperationException("database down"));

        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-elh", "umbraco-brg"));

        Assert.Equal(2, _logger.Entries.Count(e => e.Level == LogLevel.Error && e.Exception is InvalidOperationException));
    }

    [Fact]
    public async Task A_group_created_by_a_simultaneous_sign_in_is_not_an_error()
    {
        _userGroups.GetAsync("tjenesterElh").Returns(null, Substitute.For<IUserGroup>());
        _userGroups.CreateAsync(Arg.Any<IUserGroup>(), Arg.Any<Guid>(), Arg.Any<Guid[]?>())
            .ThrowsAsync(new InvalidOperationException("duplicate key in IX_umbracoUserGroup_userGroupAlias"));

        await _provisioner.EnsureUserGroupsAsync(WithRoles("umbraco-elh"));

        Assert.Empty(_logger.At(LogLevel.Error));
    }
}

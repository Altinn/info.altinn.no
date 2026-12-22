using Infoportal.Cms.Authentication.NotificationHandlers;
using Umbraco.Cms.Core.Configuration.Models;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Strings;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NSubstitute;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.Tests.Authentication;

public class AdministratorAddedAlertHandlerTests
{
    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(Options.Create(new RequestHandlerSettings()));

    private const int AdminGroupId = 1;

    private static IUser UserIn(int id, params string[] groupAliases)
    {
        var user = new User(new GlobalSettings(), "Test", $"user{id}@example.test", $"user{id}@example.test", "password") { Id = id };
        foreach (var alias in groupAliases)
        {
            user.AddGroup(new UserGroup(ShortStringHelper, 0, alias, alias, null) { Id = alias == "admin" ? AdminGroupId : 2 }.ToReadOnlyGroup());
        }

        return user;
    }

    [Fact]
    public void A_user_who_was_not_an_administrator_is_new()
    {
        var joining = UserIn(7, "editor", "admin");

        Assert.Equal([joining], AdministratorAddedAlertHandler.FindNewAdministrators([joining], new HashSet<int> { 1 }));
    }

    [Fact]
    public void A_new_user_who_is_an_administrator_is_new()
    {
        var created = UserIn(0, "admin");

        Assert.Equal([created], AdministratorAddedAlertHandler.FindNewAdministrators([created], new HashSet<int> { 1 }));
    }

    [Fact]
    public void Existing_administrators_and_other_users_are_not_new()
    {
        IUser[] saved = [UserIn(1, "admin"), UserIn(8, "editor"), UserIn(9, "tjenesterBrg")];

        Assert.Empty(AdministratorAddedAlertHandler.FindNewAdministrators(saved, new HashSet<int> { 1 }));
    }

    [Fact]
    public void Saving_and_then_saving_a_new_administrator_logs_one_error()
    {
        var existing = UserIn(1, "admin");
        var joining = UserIn(7, "editor", "admin");
        var userService = Substitute.For<IUserService>();
        userService.GetAllInGroup(AdminGroupId).Returns([existing]);
        var logger = new ListLogger<AdministratorAddedAlertHandler>();
        var handler = new AdministratorAddedAlertHandler(userService, logger);

        var saving = new UserSavingNotification([existing, joining], new EventMessages());
        handler.Handle(saving);
        handler.Handle(new UserSavedNotification([existing, joining], new EventMessages()).WithStateFrom(saving));

        var error = Assert.Single(logger.Entries);
        Assert.Equal(LogLevel.Error, error.Level);
        Assert.Contains("User 7", error.Message);
    }

    [Fact]
    public void Saving_users_who_are_not_administrators_logs_nothing()
    {
        var logger = new ListLogger<AdministratorAddedAlertHandler>();
        var handler = new AdministratorAddedAlertHandler(Substitute.For<IUserService>(), logger);
        IUser[] users = [UserIn(8, "editor")];

        var saving = new UserSavingNotification(users, new EventMessages());
        handler.Handle(saving);
        handler.Handle(new UserSavedNotification(users, new EventMessages()).WithStateFrom(saving));

        Assert.Empty(logger.Entries);
    }
}

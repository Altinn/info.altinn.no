using Infoportal.Cms.Authentication.NotificationHandlers;
using Umbraco.Cms.Core.Configuration.Models;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Strings;
using Microsoft.Extensions.Options;

namespace Infoportal.Cms.Tests.Authentication;

public class AdministratorAddedAlertHandlerTests
{
    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(Options.Create(new RequestHandlerSettings()));

    private static IUser UserIn(int id, params string[] groupAliases)
    {
        var user = new User(new GlobalSettings(), "Test", $"user{id}@example.test", $"user{id}@example.test", "password") { Id = id };
        foreach (var alias in groupAliases)
        {
            user.AddGroup(new UserGroup(ShortStringHelper, 0, alias, alias, null).ToReadOnlyGroup());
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
}

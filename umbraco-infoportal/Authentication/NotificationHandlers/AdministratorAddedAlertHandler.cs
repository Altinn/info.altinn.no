using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.Authentication.NotificationHandlers;

/// <summary>
/// Logs an error, which alerts, when a user joins the Administrators group, whether through the backoffice or an
/// Entra app role. Only DevOps should be administrators.
/// </summary>
public class AdministratorAddedAlertHandler :
    INotificationHandler<UserSavingNotification>,
    INotificationHandler<UserSavedNotification>
{
    private const string NewAdministratorsKey = "Infoportal.NewAdministrators";

    private readonly IUserService _userService;
    private readonly ILogger<AdministratorAddedAlertHandler> _logger;

    public AdministratorAddedAlertHandler(IUserService userService, ILogger<AdministratorAddedAlertHandler> logger)
    {
        _userService = userService;
        _logger = logger;
    }

    // The database still has the users' old groups while they are being saved.
    public void Handle(UserSavingNotification notification) =>
        notification.State[NewAdministratorsKey] = NewAdministrators(notification.SavedEntities.ToList());

    public void Handle(UserSavedNotification notification)
    {
        if (notification.State.TryGetValue(NewAdministratorsKey, out var value) is false || value is not IReadOnlyList<IUser> users)
        {
            return;
        }

        foreach (var user in users)
        {
            _logger.LogError(
                "User {UserId} ({UserKey}) was added to the Administrators group",
                user.Id, user.Key);
        }
    }

    public static IReadOnlyList<IUser> FindNewAdministrators(IEnumerable<IUser> savedUsers, IReadOnlySet<int> currentAdministratorIds) =>
        savedUsers
            .Where(user => user.Groups.Any(group => group.Alias == Constants.Security.AdminGroupAlias))
            .Where(user => !user.HasIdentity || !currentAdministratorIds.Contains(user.Id))
            .ToList();

    private IReadOnlyList<IUser> NewAdministrators(IReadOnlyList<IUser> savedUsers)
    {
        var adminGroup = savedUsers
            .SelectMany(user => user.Groups)
            .FirstOrDefault(group => group.Alias == Constants.Security.AdminGroupAlias);
        if (adminGroup is null)
        {
            return [];
        }

        var currentAdministratorIds = _userService.GetAllInGroup(adminGroup.Id).Select(user => user.Id).ToHashSet();
        return FindNewAdministrators(savedUsers, currentAdministratorIds);
    }
}

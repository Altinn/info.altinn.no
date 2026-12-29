using System.Collections.Concurrent;
using System.Security.Claims;
using Infoportal.Cms.Authentication.Models;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Persistence.Querying;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.OperationStatus;
using Umbraco.Cms.Core.Strings;
using Umbraco.Extensions;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// Creates the user group of a service owner the first time one of its editors signs in with Entra ID, so that
/// onboarding a service owner needs no administrator in Umbraco. The service owner must already have a published page
/// in Skjemaoversikt whose acronym matches the app role, <c>umbraco-brg</c> needs a page with the acronym <c>brg</c>,
/// and no group may start at that page yet. Failures are logged and never stop the sign-in.
/// </summary>
public class ServiceOwnerUserGroupProvisioner
{
    // Group creation checks the performing user's rights, and the signing-in user may not exist yet.
    public static readonly Guid PerformingUserKey = Constants.Security.SuperUserKey;

    private const int UserPageSize = 500;

    private readonly IUserGroupService _userGroupService;
    private readonly IUserService _userService;
    private readonly IServiceOwnerPageReader _pageReader;
    private readonly IShortStringHelper _shortStringHelper;
    private readonly ILogger<ServiceOwnerUserGroupProvisioner> _logger;

    // A role whose group can't be created comes back on every sign-in, so each problem with it is logged once per process.
    private readonly ConcurrentDictionary<string, string> _reportedProblems = new(StringComparer.OrdinalIgnoreCase);

    public ServiceOwnerUserGroupProvisioner(
        IUserGroupService userGroupService,
        IUserService userService,
        IServiceOwnerPageReader pageReader,
        IShortStringHelper shortStringHelper,
        ILogger<ServiceOwnerUserGroupProvisioner> logger)
    {
        _userGroupService = userGroupService;
        _userService = userService;
        _pageReader = pageReader;
        _shortStringHelper = shortStringHelper;
        _logger = logger;
    }

    public async Task EnsureUserGroupsAsync(ClaimsPrincipal principal)
    {
        foreach (var acronym in EntraAppRoles.ServiceOwnerAcronyms(principal))
        {
            await TryEnsureUserGroupAsync(acronym);
        }
    }

    private async Task TryEnsureUserGroupAsync(string acronym)
    {
        var alias = EntraAppRoles.ServiceOwnerUserGroupAlias(acronym);
        try
        {
            await EnsureUserGroupAsync(acronym, alias);
        }
        catch (Exception exception)
        {
            await LogFailureAsync(exception, acronym, alias);
        }
    }

    private async Task EnsureUserGroupAsync(string acronym, string alias)
    {
        if (!IsStoredAsIs(alias))
        {
            ReportOnce(acronym, "alias", () => _logger.LogError(
                "No user group can be created for the Entra app role umbraco-{Acronym}: Umbraco would store the alias {Alias} differently, and sign-in would never find it. Use only letters and digits in the role",
                acronym, alias));
            return;
        }

        if (await _userGroupService.GetAsync(alias) is not null)
        {
            return;
        }

        var page = await FindUnclaimedPageAsync(acronym);
        if (page is null)
        {
            return;
        }

        var group = ServiceOwnerUserGroupTemplate.Create(_shortStringHelper, acronym, page.Id, page.Name);
        var result = await _userGroupService.CreateAsync(group, PerformingUserKey);
        LogCreation(result.Status, acronym, alias, page);
    }

    // Umbraco cleans every alias it stores, so an alias that cleaning would change can't be looked up again.
    private bool IsStoredAsIs(string alias) =>
        alias.ToCleanString(_shortStringHelper, CleanStringType.Alias | CleanStringType.UmbracoCase) == alias;

    private async Task<ServiceOwnerPage?> FindUnclaimedPageAsync(string acronym)
    {
        var matches = (await _pageReader.ReadPublishedAsync())
            .Where(page => string.Equals(page.Acronym, acronym, StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (matches.Count != 1)
        {
            ReportOnce(acronym, $"count {matches.Count}", () => _logger.LogWarning(
                "No user group was created for the Entra app role umbraco-{Acronym}: found {Count} published service owner pages with the acronym {Acronym}, expected one",
                acronym, matches.Count, acronym));
            return null;
        }

        var page = matches[0];
        if (await IsStartNodeOfAnyoneAsync(page))
        {
            // A service owner's editors can publish any acronym on their own page, which is their start node.
            ReportOnce(acronym, $"claimed {page.Id}", () => _logger.LogWarning(
                "No user group was created for the Entra app role umbraco-{Acronym}: the page {ProviderName} ({ProviderPageKey}) with that acronym is already the start node of a group or a user",
                acronym, page.Name, page.Key));
            return null;
        }

        return page;
    }

    private async Task<bool> IsStartNodeOfAnyoneAsync(ServiceOwnerPage page) =>
        (await _userGroupService.GetAllAsync(0, int.MaxValue)).Items.Any(group => group.StartContentId == page.Id)
        || AllUsers().Any(user => user.StartContentIds?.Contains(page.Id) == true);

    private IEnumerable<IUser> AllUsers()
    {
        long total;
        long pageIndex = 0;
        do
        {
            var users = _userService.GetAll(
                pageIndex++, UserPageSize, out total, "username", Direction.Ascending, filter: (IQuery<IUser>?)null);
            foreach (var user in users)
            {
                yield return user;
            }
        }
        while (pageIndex * UserPageSize < total);
    }

    private void ReportOnce(string acronym, string problem, Action log)
    {
        if (_reportedProblems.TryGetValue(acronym, out var reported) && reported == problem)
        {
            return;
        }

        _reportedProblems[acronym] = problem;
        log();
    }

    private void LogCreation(UserGroupOperationStatus status, string acronym, string alias, ServiceOwnerPage page)
    {
        if (status == UserGroupOperationStatus.Success)
        {
            _logger.LogInformation(
                "Created the user group {Alias} for the service owner {ProviderName} ({ProviderPageKey})",
                alias, page.Name, page.Key);
            return;
        }

        if (status != UserGroupOperationStatus.DuplicateAlias)
        {
            ReportOnce(acronym, $"status {status}", () => _logger.LogError(
                "Could not create the user group {Alias} for the service owner {ProviderName}: {Status}",
                alias, page.Name, status));
        }
    }

    private async Task LogFailureAsync(Exception exception, string acronym, string alias)
    {
        // Two editors signing in at once both try to create the group, and the second insert breaks the unique alias.
        if (await GroupExistsAsync(alias))
        {
            return;
        }

        ReportOnce(acronym, $"exception {exception.GetType().FullName}", () => _logger.LogError(
            exception, "Could not create the user group {Alias}; the user signs in without it", alias));
    }

    private async Task<bool> GroupExistsAsync(string alias)
    {
        try
        {
            return await _userGroupService.GetAsync(alias) is not null;
        }
        catch (Exception)
        {
            return false;
        }
    }
}

using System.Collections.Concurrent;
using System.Security.Claims;
using Infoportal.Cms.Authentication.Models;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.OperationStatus;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// Creates the user group of a service owner the first time one of its editors signs in with Entra ID, so that
/// onboarding a service owner needs no administrator in Umbraco. The service owner must already have a published page
/// in Skjemaoversikt whose acronym matches the app role: <c>umbraco-brg</c> needs a page with the acronym <c>brg</c>.
/// Failures are logged and never stop the sign-in.
/// </summary>
public class ServiceOwnerUserGroupProvisioner
{
    // Group creation checks the performing user's rights, and the signing-in user may not exist yet.
    public static readonly Guid PerformingUserKey = Constants.Security.SuperUserKey;

    private readonly IUserGroupService _userGroupService;
    private readonly IServiceOwnerPageReader _pageReader;
    private readonly IShortStringHelper _shortStringHelper;
    private readonly ILogger<ServiceOwnerUserGroupProvisioner> _logger;

    // Roles without a page come back on every sign-in, so their warning is logged once per process.
    private readonly ConcurrentDictionary<string, bool> _reportedAcronyms = new(StringComparer.OrdinalIgnoreCase);

    public ServiceOwnerUserGroupProvisioner(
        IUserGroupService userGroupService,
        IServiceOwnerPageReader pageReader,
        IShortStringHelper shortStringHelper,
        ILogger<ServiceOwnerUserGroupProvisioner> logger)
    {
        _userGroupService = userGroupService;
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
            await LogFailureAsync(exception, alias);
        }
    }

    private async Task EnsureUserGroupAsync(string acronym, string alias)
    {
        if (await _userGroupService.GetAsync(alias) is not null)
        {
            return;
        }

        var page = await FindPageAsync(acronym);
        if (page is null)
        {
            return;
        }

        var group = ServiceOwnerUserGroupTemplate.Create(_shortStringHelper, acronym, page.Id, page.Name);
        var result = await _userGroupService.CreateAsync(group, PerformingUserKey);
        LogCreation(result.Status, alias, page);
    }

    private async Task<ServiceOwnerPage?> FindPageAsync(string acronym)
    {
        var matches = (await _pageReader.ReadPublishedAsync())
            .Where(page => string.Equals(page.Acronym, acronym, StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (matches.Count == 1)
        {
            return matches[0];
        }

        if (_reportedAcronyms.TryAdd(acronym, true))
        {
            // The user signs in without this group.
            _logger.LogWarning(
                "No user group was created for the Entra app role umbraco-{Acronym}: found {Count} published service owner pages with the acronym {Acronym}, expected one",
                acronym, matches.Count, acronym);
        }

        return null;
    }

    private void LogCreation(UserGroupOperationStatus status, string alias, ServiceOwnerPage page)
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
            _logger.LogError(
                "Could not create the user group {Alias} for the service owner {ProviderName}: {Status}",
                alias, page.Name, status);
        }
    }

    private async Task LogFailureAsync(Exception exception, string alias)
    {
        // Two editors signing in at once both try to create the group, and the second insert breaks the unique alias.
        if (await GroupExistsAsync(alias))
        {
            return;
        }

        _logger.LogError(exception, "Could not create the user group {Alias}; the user signs in without it", alias);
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

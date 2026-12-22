using System.Security.Claims;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.OperationStatus;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// Creates the user group of a service owner the first time one of its editors signs in with Entra ID, so that
/// onboarding a service owner needs no administrator in Umbraco. The service owner must already have a page in
/// Skjemaoversikt whose acronym matches the app role: <c>umbraco-brg</c> needs a page with the acronym <c>brg</c>.
/// </summary>
public class ServiceOwnerUserGroupProvisioner
{
    public const string ProviderPageAlias = "providerPage";
    public const string ProviderAcronymAlias = "providerAcronym";

    private const int MaxProviderPages = 1000;

    // Group creation checks the performing user's rights, and the signing-in user may not exist yet.
    private static readonly Guid PerformingUserKey = Constants.Security.SuperUserKey;

    private readonly IUserGroupService _userGroupService;
    private readonly IContentService _contentService;
    private readonly IContentTypeService _contentTypeService;
    private readonly IShortStringHelper _shortStringHelper;
    private readonly ILogger<ServiceOwnerUserGroupProvisioner> _logger;

    public ServiceOwnerUserGroupProvisioner(
        IUserGroupService userGroupService,
        IContentService contentService,
        IContentTypeService contentTypeService,
        IShortStringHelper shortStringHelper,
        ILogger<ServiceOwnerUserGroupProvisioner> logger)
    {
        _userGroupService = userGroupService;
        _contentService = contentService;
        _contentTypeService = contentTypeService;
        _shortStringHelper = shortStringHelper;
        _logger = logger;
    }

    public async Task EnsureUserGroupsAsync(ClaimsPrincipal principal)
    {
        foreach (var acronym in EntraAppRoles.ServiceOwnerAcronyms(principal))
        {
            await EnsureUserGroupAsync(acronym);
        }
    }

    private async Task EnsureUserGroupAsync(string acronym)
    {
        var alias = EntraAppRoles.ServiceOwnerUserGroupAlias(acronym);
        if (await _userGroupService.GetAsync(alias) is not null)
        {
            return;
        }

        var providerPage = FindProviderPage(acronym);
        if (providerPage is null)
        {
            return;
        }

        var group = ServiceOwnerUserGroupTemplate.Create(_shortStringHelper, acronym, providerPage.Id, providerPage.Name ?? acronym);
        var result = await _userGroupService.CreateAsync(group, PerformingUserKey);
        LogCreation(result.Status, alias, providerPage);
    }

    private IContent? FindProviderPage(string acronym)
    {
        var contentType = _contentTypeService.Get(ProviderPageAlias);
        var matches = contentType is null
            ? []
            : _contentService.GetPagedOfType(contentType.Id, 0, MaxProviderPages, out _, filter: null!)
                .Where(page => !page.Trashed && HasAcronym(page, acronym))
                .ToList();

        if (matches.Count == 1)
        {
            return matches[0];
        }

        // The user signs in without the group, and is refused unless another role gives them one.
        _logger.LogWarning(
            "No user group was created for the Entra app role umbraco-{Acronym}: found {Count} service owner pages in Skjemaoversikt with the acronym {Acronym}, expected one",
            acronym, matches.Count, acronym);
        return null;
    }

    private static bool HasAcronym(IContent page, string acronym) =>
        string.Equals(page.GetValue<string>(ProviderAcronymAlias)?.Trim(), acronym, StringComparison.OrdinalIgnoreCase);

    private void LogCreation(UserGroupOperationStatus status, string alias, IContent providerPage)
    {
        switch (status)
        {
            case UserGroupOperationStatus.Success:
                _logger.LogInformation(
                    "Created the user group {Alias} for the service owner {ProviderName} ({ProviderPageKey})",
                    alias, providerPage.Name, providerPage.Key);
                break;
            case UserGroupOperationStatus.DuplicateAlias:
                // Another sign-in created it at the same time.
                break;
            default:
                _logger.LogError(
                    "Could not create the user group {Alias} for the service owner {ProviderName}: {Status}",
                    alias, providerPage.Name, status);
                break;
        }
    }
}

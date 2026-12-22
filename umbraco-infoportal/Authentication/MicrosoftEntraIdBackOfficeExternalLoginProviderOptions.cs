using Infoportal.Cms.Authentication.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Api.Management.Security;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.Authentication;

/// <summary>
/// Configuration options for Microsoft Entra ID (Azure AD) backoffice external login provider.
/// </summary>
public class MicrosoftEntraIdBackOfficeExternalLoginProviderOptions : IConfigureNamedOptions<BackOfficeExternalLoginProviderOptions>
{
    public const string SchemeName = "MicrosoftEntraId";

    // IUserGroupService is resolved at sign-in: Umbraco builds these options while it builds the services that
    // IUserGroupService depends on, and injecting it makes dependency injection recurse until startup hangs.
    private readonly IServiceProvider _services;
    private readonly ILogger<MicrosoftEntraIdBackOfficeExternalLoginProviderOptions> _logger;

    public MicrosoftEntraIdBackOfficeExternalLoginProviderOptions(
        IServiceProvider services,
        ILogger<MicrosoftEntraIdBackOfficeExternalLoginProviderOptions> logger)
    {
        _services = services;
        _logger = logger;
    }

    public void Configure(string? name, BackOfficeExternalLoginProviderOptions options)
    {
        if (name != Constants.Security.BackOfficeExternalAuthenticationTypePrefix + SchemeName)
        {
            return;
        }

        Configure(options);
    }

    public void Configure(BackOfficeExternalLoginProviderOptions options)
    {
        options.AutoLinkOptions = new ExternalSignInAutoLinkOptions(
            autoLinkExternalAccount: true,
            defaultUserGroups: Array.Empty<string>(),
            defaultCulture: null,
            allowManualLinking: true
        )
        {
            OnAutoLinking = (autoLinkUser, loginInfo) =>
            {
                var nameClaim = loginInfo.Principal.FindFirst("name");
                if (nameClaim != null)
                {
                    autoLinkUser.Name = nameClaim.Value;
                }
            },

            OnExternalLogin = SyncUser,
        };

        options.DenyLocalLogin = true;
    }

    /// <summary>
    /// Gives the user the groups their Entra app roles map to, and refuses them when none of those groups exist.
    /// </summary>
    private bool SyncUser(BackOfficeIdentityUser user, ExternalLoginInfo loginInfo)
    {
        var nameClaim = loginInfo.Principal.FindFirst("name");
        if (nameClaim != null)
        {
            user.Name = nameClaim.Value;
        }

        var mappedGroups = EntraAppRoles.UserGroupAliases(loginInfo.Principal);
        var existingGroups = ExistingGroupAliases(mappedGroups);
        if (existingGroups.Count == 0)
        {
            _logger.LogInformation(
                "Refused Entra ID sign-in of {ProviderKey}: none of the user groups their app roles map to exist ({MappedGroups})",
                loginInfo.ProviderKey, string.Join(", ", mappedGroups));
            return false;
        }

        user.Roles.Clear();
        foreach (var group in existingGroups)
        {
            user.AddRole(group);
        }

        return true;
    }

    // Umbraco calls OnExternalLogin synchronously, so the lookup has to block.
    private IReadOnlyList<string> ExistingGroupAliases(IReadOnlyList<string> aliases) =>
        aliases.Count == 0
            ? []
            : _services.GetRequiredService<IUserGroupService>().GetAsync(aliases.ToArray()).GetAwaiter().GetResult()
                .Select(group => group.Alias)
                .ToList();
}

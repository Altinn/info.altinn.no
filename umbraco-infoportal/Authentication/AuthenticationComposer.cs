using Infoportal.Cms.Authentication.NotificationHandlers;
using Infoportal.Cms.Authentication.Services;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Api.Management.Security;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Infrastructure.Manifest;

namespace Infoportal.Cms.Authentication;

/// <summary>
/// Composer for registering Microsoft Entra ID authentication in Umbraco backoffice.
/// </summary>
public class MicrosoftEntraIdBackOfficeExternalLoginComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        var explicitEnabled = builder.Config.GetValue<bool?>("MicrosoftEntraId:Enabled");
        var clientId = builder.Config["MicrosoftEntraId:ClientId"];
        var clientSecret = builder.Config["MicrosoftEntraId:ClientSecret"];
        var authority = builder.Config["MicrosoftEntraId:Authority"];
        var callbackPath = builder.Config["MicrosoftEntraId:CallbackPath"];

        var hasRequiredConfiguration =
            !string.IsNullOrWhiteSpace(clientId) &&
            !string.IsNullOrWhiteSpace(clientSecret) &&
            !string.IsNullOrWhiteSpace(authority) &&
            !string.IsNullOrWhiteSpace(callbackPath);

        var shouldEnable = explicitEnabled ?? hasRequiredConfiguration;

        builder.AddNotificationHandler<UserSavingNotification, AdministratorAddedAlertHandler>();
        builder.AddNotificationHandler<UserSavedNotification, AdministratorAddedAlertHandler>();

        if (!shouldEnable)
        {
            return;
        }

        if (!hasRequiredConfiguration)
        {
            throw new InvalidOperationException(
                "Microsoft Entra ID backoffice login is enabled, but one or more required settings are missing: " +
                "MicrosoftEntraId:ClientId, MicrosoftEntraId:ClientSecret, MicrosoftEntraId:Authority, MicrosoftEntraId:CallbackPath.");
        }

        builder.Services.ConfigureOptions<MicrosoftEntraIdBackOfficeExternalLoginProviderOptions>();
        builder.Services.ConfigureOptions<ConfigureMicrosoftEntraIdAuthenticationOptions>();
        builder.Services.AddSingleton<IPackageManifestReader, MicrosoftEntraIdPackageManifestReader>();
        builder.Services.AddSingleton<IServiceOwnerPageReader, ServiceOwnerPageReader>();
        builder.Services.AddSingleton<ServiceOwnerUserGroupProvisioner>();

        builder.AddBackOfficeExternalLogins(logins =>
        {
            logins.AddBackOfficeLogin(
                backOfficeAuthenticationBuilder =>
                {
                    var schemeName = BackOfficeAuthenticationBuilder.SchemeForBackOffice(
                        MicrosoftEntraIdBackOfficeExternalLoginProviderOptions.SchemeName);

                    ArgumentNullException.ThrowIfNull(schemeName);

                    backOfficeAuthenticationBuilder.AddOpenIdConnect(
                        schemeName,
                        options =>
                        {
                            // Config handled elsewhere
                        });
                });
        });
    }
}
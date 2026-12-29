using System.Security.Claims;
using Infoportal.Cms.Authentication;
using Infoportal.Cms.Authentication.Models;
using Infoportal.Cms.Authentication.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NSubstitute;
using Umbraco.Cms.Core.Configuration.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.Authentication;

public class EntraTokenValidatedTests
{
    [Fact]
    public async Task A_validated_token_ensures_the_service_owner_groups_of_its_roles()
    {
        var pages = Substitute.For<IServiceOwnerPageReader>();
        pages.ReadPublishedAsync().Returns(Array.Empty<ServiceOwnerPage>());
        var userGroups = Substitute.For<IUserGroupService>();
        var services = new ServiceCollection()
            .AddSingleton(new ServiceOwnerUserGroupProvisioner(
                userGroups,
                Substitute.For<IUserService>(),
                pages,
                new DefaultShortStringHelper(Options.Create(new RequestHandlerSettings())),
                new ListLogger<ServiceOwnerUserGroupProvisioner>()))
            .BuildServiceProvider();

        var options = new OpenIdConnectOptions();
        new ConfigureMicrosoftEntraIdAuthenticationOptions(Configuration()).Configure(options);
        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, "umbraco-elh")], "test"));
        var context = new TokenValidatedContext(
            new DefaultHttpContext { RequestServices = services },
            new AuthenticationScheme("entra", null, typeof(OpenIdConnectHandler)),
            options,
            principal,
            new AuthenticationProperties());

        await options.Events.TokenValidated(context);

        await userGroups.Received(1).GetAsync("tjenesterElh");
    }

    private static IConfiguration Configuration() =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["MicrosoftEntraId:ClientId"] = "client-id",
                ["MicrosoftEntraId:ClientSecret"] = "client-secret",
                ["MicrosoftEntraId:Authority"] = "https://login.example.test/tenant/v2.0",
                ["MicrosoftEntraId:CallbackPath"] = "/signin-entra",
            })
            .Build();
}

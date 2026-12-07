using Asp.Versioning;
using Infoportal.Cms.Hosting.Services;
using Infoportal.Cms.Siteimprove.Models;
using Infoportal.Cms.Siteimprove.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Core.Configuration;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Security.Authorization;
using Umbraco.Cms.Web.Common.Authorization;
using Umbraco.Extensions;

namespace Infoportal.Cms.Siteimprove.Controllers;

[ApiVersion("1.0")]
[VersionedApiBackOfficeRoute("siteimprove")]
[ApiExplorerSettings(GroupName = "Siteimprove")]
public class SiteimproveController : ManagementApiControllerBase
{
    private readonly SiteimprovePageUrlService _pageUrlService;
    private readonly IUmbracoVersion _umbracoVersion;
    private readonly IAuthorizationService _authorizationService;
    private readonly EnvironmentResolver _environmentResolver;
    private readonly IBackOfficeSecurityAccessor _backOfficeSecurityAccessor;

    public SiteimproveController(
        SiteimprovePageUrlService pageUrlService,
        IUmbracoVersion umbracoVersion,
        IAuthorizationService authorizationService,
        EnvironmentResolver environmentResolver,
        IBackOfficeSecurityAccessor backOfficeSecurityAccessor)
    {
        _pageUrlService = pageUrlService;
        _umbracoVersion = umbracoVersion;
        _authorizationService = authorizationService;
        _environmentResolver = environmentResolver;
        _backOfficeSecurityAccessor = backOfficeSecurityAccessor;
    }

    [HttpGet("settings")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(SiteimproveSettings), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [EndpointSummary("What the Siteimprove Content Assistant needs to start, and where its findings come from.")]
    public IActionResult Settings()
    {
        if (!AllowsContentAssistant())
        {
            return Forbid();
        }

        return Ok(new SiteimproveSettings(
            _umbracoVersion.Version.ToString(),
            _pageUrlService.SourceHost(_environmentResolver.EnvironmentName)));
    }

    [HttpGet("document/{id:guid}/url")]
    [MapToApiVersion("1.0")]
    [Authorize(Policy = AuthorizationPolicies.TreeAccessDocuments)]
    [ProducesResponseType(typeof(SiteimprovePageUrl), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [EndpointSummary("The public URL of a published document, which the Siteimprove Content Assistant looks up.")]
    public async Task<IActionResult> PageUrl(Guid id, [FromQuery] string? culture)
    {
        if (!AllowsContentAssistant())
        {
            return Forbid();
        }

        AuthorizationResult authorization = await _authorizationService.AuthorizeResourceAsync(
            User,
            ContentPermissionResource.WithKeys(ActionBrowse.ActionLetter, id),
            AuthorizationPolicies.ContentPermissionByResource);
        if (!authorization.Succeeded)
        {
            return Forbid();
        }

        return Ok(new SiteimprovePageUrl(await _pageUrlService.GetPublicUrlAsync(id, culture)));
    }

    private bool AllowsContentAssistant()
    {
        IUser? user = _backOfficeSecurityAccessor.BackOfficeSecurity?.CurrentUser;
        return user is not null && SiteimprovePermissions.AllowsContentAssistant(user.Groups);
    }
}

using Asp.Versioning;
using Infoportal.Cms.Siteimprove.Models;
using Infoportal.Cms.Siteimprove.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Core.Configuration;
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

    public SiteimproveController(
        SiteimprovePageUrlService pageUrlService,
        IUmbracoVersion umbracoVersion,
        IAuthorizationService authorizationService)
    {
        _pageUrlService = pageUrlService;
        _umbracoVersion = umbracoVersion;
        _authorizationService = authorizationService;
    }

    [HttpGet("version")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(SiteimproveUmbracoVersion), StatusCodes.Status200OK)]
    [EndpointSummary("The Umbraco version, which the Siteimprove Content Assistant reports as its platform.")]
    public IActionResult Version() => Ok(new SiteimproveUmbracoVersion(_umbracoVersion.Version.ToString()));

    [HttpGet("document/{id:guid}/url")]
    [MapToApiVersion("1.0")]
    [Authorize(Policy = AuthorizationPolicies.TreeAccessDocuments)]
    [ProducesResponseType(typeof(SiteimprovePageUrl), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [EndpointSummary("The public URL of a published document, which the Siteimprove Content Assistant looks up.")]
    public async Task<IActionResult> PageUrl(Guid id, [FromQuery] string? culture)
    {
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
}

using Asp.Versioning;
using Infoportal.Cms.EditorGuides.Models;
using Infoportal.Cms.EditorGuides.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Web.Common.Authorization;

namespace Infoportal.Cms.EditorGuides.Controllers;

[ApiVersion("1.0")]
[VersionedApiBackOfficeRoute("editor-guides")]
[ApiExplorerSettings(GroupName = "Editor Guides")]
[Authorize(Policy = AuthorizationPolicies.BackOfficeAccess)]
public class EditorGuidesController : ManagementApiControllerBase
{
    private readonly EditorGuideReader _reader;
    private readonly IBackOfficeSecurityAccessor _backOfficeSecurityAccessor;

    public EditorGuidesController(EditorGuideReader reader, IBackOfficeSecurityAccessor backOfficeSecurityAccessor)
    {
        _reader = reader;
        _backOfficeSecurityAccessor = backOfficeSecurityAccessor;
    }

    [HttpGet]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(EditorGuideList), StatusCodes.Status200OK)]
    [EndpointSummary("The published editor guides for the audiences the current user's groups belong to.")]
    public async Task<IActionResult> List()
    {
        IUser? user = _backOfficeSecurityAccessor.BackOfficeSecurity?.CurrentUser;
        if (user is null)
        {
            return Unauthorized();
        }

        IReadOnlySet<string> audiences = EditorGuideAudienceResolver.Resolve(user.Groups.Select(group => group.Alias));
        return Ok(new EditorGuideList(await _reader.GetGuidesForAsync(audiences)));
    }

    [HttpPost("preview")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(EditorGuidePreview), StatusCodes.Status200OK)]
    [EndpointSummary("A guide's body as the guides show it, from the markup in the editor, for the preview of a guide.")]
    public IActionResult Preview(EditorGuidePreviewRequest request)
        => Ok(new EditorGuidePreview(_reader.ToHtml(request.Markup)));
}

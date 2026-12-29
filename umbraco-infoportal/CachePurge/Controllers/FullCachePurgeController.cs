using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Web.Common.Authorization;
using Infoportal.Cms.CachePurge.Jobs;
using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.CachePurge.Controllers;

[ApiVersion("1.0")]
[VersionedApiBackOfficeRoute("cache-purge/full")]
[ApiExplorerSettings(GroupName = "Cache purge")]
[Authorize(Policy = AuthorizationPolicies.RequireAdminAccess)]
public class FullCachePurgeController : ManagementApiControllerBase
{
    private readonly FullPurgePlanner _planner;
    private readonly GradualCachePurge _gradualPurge;
    private readonly IBackOfficeSecurityAccessor _backOfficeSecurityAccessor;
    private readonly IOptionsMonitor<CloudflareOptions> _options;
    private readonly ILogger<FullCachePurgeController> _logger;

    public FullCachePurgeController(
        FullPurgePlanner planner,
        GradualCachePurge gradualPurge,
        IBackOfficeSecurityAccessor backOfficeSecurityAccessor,
        IOptionsMonitor<CloudflareOptions> options,
        ILogger<FullCachePurgeController> logger)
    {
        _planner = planner;
        _gradualPurge = gradualPurge;
        _backOfficeSecurityAccessor = backOfficeSecurityAccessor;
        _options = options;
        _logger = logger;
    }

    [HttpPost]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    [EndpointSummary("Purge every page of this environment from the Cloudflare cache, section by section.")]
    [EndpointDescription("Purges one section at a time with a pause between them, so the pages are not all rebuilt against Umbraco at once. Runs in the background, in place of a purge that is running; poll /status for progress.")]
    public IActionResult Start()
    {
        if (!_options.CurrentValue.IsConfigured)
            return Conflict(ConflictDetails("Nothing to purge", "Cloudflare is not configured for this environment."));

        IReadOnlyList<PurgeStep> steps = _planner.PlanFullPurge();
        if (steps.Count == 0)
            return Conflict(ConflictDetails("Nothing to purge", "This environment has no site URL in Cloudflare:SiteBaseUrls."));

        _gradualPurge.StartFullPurge(steps, "Backoffice");
        _logger.LogWarning(
            "Purge of the whole site in {Steps} steps started by user {UserId}",
            steps.Count, _backOfficeSecurityAccessor.BackOfficeSecurity?.CurrentUser?.Id);
        return Accepted();
    }

    [HttpGet("status")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(GradualCachePurgeStatus), StatusCodes.Status200OK)]
    [EndpointSummary("Get the progress of the current or last purge.")]
    public IActionResult Status() => Ok(_gradualPurge.Status);

    private static ProblemDetails ConflictDetails(string title, string detail) => new()
    {
        Title = title,
        Detail = detail,
        Status = StatusCodes.Status409Conflict,
        Type = "Error",
    };
}

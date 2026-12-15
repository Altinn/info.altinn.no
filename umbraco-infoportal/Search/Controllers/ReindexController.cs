using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Web.Common.Authorization;
using Infoportal.Cms.Search.Jobs;

namespace Infoportal.Cms.Search.Controllers;

[ApiVersion("1.0")]
[VersionedApiBackOfficeRoute("search/reindex")]
[ApiExplorerSettings(GroupName = "Search")]
[Authorize(Policy = AuthorizationPolicies.RequireAdminAccess)]
public class ReindexController : ManagementApiControllerBase
{
    private readonly ReindexBackgroundJob _job;
    private readonly ILogger<ReindexController> _logger;
    private readonly IBackOfficeSecurityAccessor _backOfficeSecurityAccessor;

    public ReindexController(
        ReindexBackgroundJob job,
        ILogger<ReindexController> logger,
        IBackOfficeSecurityAccessor backOfficeSecurityAccessor)
    {
        _job = job;
        _logger = logger;
        _backOfficeSecurityAccessor = backOfficeSecurityAccessor;
    }

    [HttpPost]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    [EndpointSummary("Trigger a full Elasticsearch reindex.")]
    [EndpointDescription("Reindexes all published Umbraco content into new nb/nn/en indices and swaps the aliases over when done, so search stays available. Runs as a background task; poll /status for progress.")]
    public IActionResult Start()
    {
        if (ReindexBackgroundJob.IsRunning)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Reindex already running",
                Detail = "A reindex job is already in progress. Wait for it to finish before starting another.",
                Status = StatusCodes.Status409Conflict,
                Type = "Error",
            });
        }

        _ = Task.Run(() => _job.ExecuteReindexAsync(CancellationToken.None));
        _logger.LogInformation(
            "Manual reindex triggered by user {UserId}",
            _backOfficeSecurityAccessor.BackOfficeSecurity?.CurrentUser?.Id);
        return Accepted();
    }

    [HttpGet("status")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(ReindexStatusResponse), StatusCodes.Status200OK)]
    [EndpointSummary("Get current reindex progress.")]
    public IActionResult Status() => Ok(new ReindexStatusResponse(
        Status: ReindexBackgroundJob.Status,
        IsRunning: ReindexBackgroundJob.IsRunning,
        TotalItems: ReindexBackgroundJob.TotalItems,
        ProcessedItems: ReindexBackgroundJob.ProcessedItems,
        PercentComplete: ReindexBackgroundJob.TotalItems > 0
            ? (int)(100.0 * ReindexBackgroundJob.ProcessedItems / ReindexBackgroundJob.TotalItems)
            : 0));

    public record ReindexStatusResponse(
        string Status,
        bool IsRunning,
        int TotalItems,
        int ProcessedItems,
        int PercentComplete);
}

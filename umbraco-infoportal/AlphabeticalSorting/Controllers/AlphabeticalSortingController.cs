using Asp.Versioning;
using Infoportal.Cms.AlphabeticalSorting.Models;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Web.Common.Authorization;

namespace Infoportal.Cms.AlphabeticalSorting.Controllers;

[ApiVersion("1.0")]
[VersionedApiBackOfficeRoute("alphabetical-sorting")]
[ApiExplorerSettings(GroupName = "AlphabeticalSorting")]
[Authorize(Policy = AuthorizationPolicies.RequireAdminAccess)]
public class AlphabeticalSortingController : ManagementApiControllerBase
{
    private readonly IAlphabeticalSorter _sorter;
    private readonly SortingRunner _runner;
    private readonly IBackOfficeSecurityAccessor _backOfficeSecurityAccessor;
    private readonly ILogger<AlphabeticalSortingController> _logger;

    public AlphabeticalSortingController(
        IAlphabeticalSorter sorter,
        SortingRunner runner,
        IBackOfficeSecurityAccessor backOfficeSecurityAccessor,
        ILogger<AlphabeticalSortingController> logger)
    {
        _sorter = sorter;
        _runner = runner;
        _backOfficeSecurityAccessor = backOfficeSecurityAccessor;
        _logger = logger;
    }

    [HttpPost]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    [EndpointSummary("Run the nightly alphabetical sorting now.")]
    [EndpointDescription("Runs in the background, also when AlphabeticalSorting:Enabled turns the nightly run off; poll /status for the result.")]
    public async Task<IActionResult> Start()
    {
        if (!_sorter.CanSort())
        {
            return Failure(
                StatusCodes.Status400BadRequest,
                "The database cannot sort in Norwegian",
                "The sorting needs SQL Server, and this Umbraco runs on another database.");
        }

        if (!await _runner.TryStartAsync())
        {
            return Failure(
                StatusCodes.Status409Conflict,
                "Sorting already running",
                "The nodes are already being sorted. Wait for that run to finish before starting another.");
        }

        _logger.LogInformation(
            "Manual alphabetical sorting triggered by user {UserId}",
            _backOfficeSecurityAccessor.BackOfficeSecurity?.CurrentUser?.Id);
        return Accepted();
    }

    [HttpGet("status")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(SortingStatus), StatusCodes.Status200OK)]
    [EndpointSummary("Get whether the sorting runs, and the result of the latest run.")]
    public async Task<IActionResult> Status() => Ok(await _runner.GetStatusAsync());

    private ObjectResult Failure(int status, string title, string detail) =>
        StatusCode(status, new ProblemDetails { Status = status, Title = title, Detail = detail, Type = "Error" });
}

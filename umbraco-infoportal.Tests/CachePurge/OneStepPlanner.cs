using Infoportal.Cms.CachePurge.Models;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

/// <summary>
/// Plans a purge of the whole site as a single step, as planning one needs a running Umbraco.
/// </summary>
public sealed class OneStepPlanner() : FullPurgePlanner(null!, null!, null!, null!)
{
    public override IReadOnlyList<PurgeStep> PlanFullPurge() => [new PurgeStep([], ["https://site.example/"])];

    public override IReadOnlyList<PurgeStep> PlanSection(Guid key) => PlanFullPurge();
}

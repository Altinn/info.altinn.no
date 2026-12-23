namespace Infoportal.Cms.CachePurge.Models;

public record GradualCachePurgeStatus(
    bool IsRunning,
    string Reason,
    int TotalSteps,
    int CompletedSteps,
    int FailedSteps,
    DateTimeOffset? StartedAt,
    DateTimeOffset? NextStepAt,
    DateTimeOffset? FinishedAt)
{
    public static readonly GradualCachePurgeStatus Idle = new(false, "", 0, 0, 0, null, null, null);
}

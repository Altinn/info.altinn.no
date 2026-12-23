namespace Infoportal.Cms.CachePurge.Services;

public interface IGlobalDataCachePurgeService
{
    // Returns false when it is not configured for this environment and so did nothing.
    Task<bool> PurgeAsync(CancellationToken ct = default);
}

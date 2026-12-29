using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

public sealed class FakeCloudflare : ICloudflareCachePurgeService
{
    private readonly TaskCompletionSource<string[]> _purgedUrls = new();
    private readonly TaskCompletionSource _purgedEverything = new();

    public Task<string[]> PurgedUrls => _purgedUrls.Task;

    public Task PurgedEverything => _purgedEverything.Task;

    public Task PurgeUrlsAsync(IEnumerable<string> absoluteUrls, CancellationToken ct = default)
    {
        _purgedUrls.TrySetResult(absoluteUrls.ToArray());
        return Task.CompletedTask;
    }

    public Task PurgePrefixesAsync(IEnumerable<string> prefixes, CancellationToken ct = default) => Task.CompletedTask;

    public Task PurgeEverythingAsync(CancellationToken ct = default)
    {
        _purgedEverything.TrySetResult();
        return Task.CompletedTask;
    }
}

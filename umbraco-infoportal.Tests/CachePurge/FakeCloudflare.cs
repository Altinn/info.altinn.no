using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

public sealed class FakeCloudflare : ICloudflareCachePurgeService
{
    private readonly TaskCompletionSource<string[]> _purgedUrls = new();
    private readonly TaskCompletionSource<string[]> _purgedPrefixes = new();

    public Task<string[]> PurgedUrls => _purgedUrls.Task;

    public Task<string[]> PurgedPrefixes => _purgedPrefixes.Task;

    public Task PurgeUrlsAsync(IEnumerable<string> absoluteUrls, CancellationToken ct = default)
    {
        string[] urls = absoluteUrls.ToArray();
        if (urls.Length > 0) _purgedUrls.TrySetResult(urls);
        return Task.CompletedTask;
    }

    public Task PurgePrefixesAsync(IEnumerable<string> prefixes, CancellationToken ct = default)
    {
        _purgedPrefixes.TrySetResult(prefixes.ToArray());
        return Task.CompletedTask;
    }
}

using System.Net;
using Infoportal.Cms.CachePurge;
using Infoportal.Cms.CachePurge.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Infoportal.Cms.Tests.CachePurge;

public class CloudflareCachePurgeServiceTests
{
    [Fact]
    public async Task A_batch_that_fails_does_not_keep_the_others_from_being_sent()
    {
        var api = new FailsFirstRequest();
        IOptionsMonitor<CloudflareOptions> options = new ServiceCollection()
            .Configure<CloudflareOptions>(o =>
            {
                o.Enabled = true;
                o.ZoneId = "zone";
                o.ApiToken = new string('x', 40);
                o.MaxUrlsPerRequest = 1;
            })
            .BuildServiceProvider()
            .GetRequiredService<IOptionsMonitor<CloudflareOptions>>();
        var service = new CloudflareCachePurgeService(
            new HttpClient(api) { BaseAddress = new Uri("https://cloudflare.example/") },
            options,
            NullLogger<CloudflareCachePurgeService>.Instance);

        await Assert.ThrowsAsync<AggregateException>(() => service.PurgePrefixesAsync(["a/", "b/", "c/"]));

        Assert.Equal(["a/", "b/", "c/"], api.Bodies.Select(body => body.Split('"')[3]));
    }

    private sealed class FailsFirstRequest : HttpMessageHandler
    {
        public List<string> Bodies { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Bodies.Add(await request.Content!.ReadAsStringAsync(ct));
            return new HttpResponseMessage(Bodies.Count == 1 ? HttpStatusCode.TooManyRequests : HttpStatusCode.OK);
        }
    }
}

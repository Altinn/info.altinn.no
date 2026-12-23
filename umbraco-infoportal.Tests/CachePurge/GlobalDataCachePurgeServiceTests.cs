using System.Net;
using Infoportal.Cms.CachePurge;
using Infoportal.Cms.CachePurge.Services;
using Infoportal.Cms.Hosting.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Infoportal.Cms.Tests.CachePurge;

public class GlobalDataCachePurgeServiceTests
{
    private const string Token = "test-token-not-a-secret";

    [Fact]
    public async Task Deletes_the_global_data_on_the_environments_site_with_the_token()
    {
        RecordingHandler handler = new(HttpStatusCode.NoContent);

        bool purged = await CreateService(handler, "https://cms.at22.altinn.info", Token).PurgeAsync();

        Assert.True(purged);
        HttpRequestMessage request = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Delete, request.Method);
        Assert.Equal("https://info.at22.altinn.cloud/api/global-data", request.RequestUri?.ToString());
        Assert.Equal($"Bearer {Token}", request.Headers.Authorization?.ToString());
    }

    [Theory]
    [InlineData("https://cms.at22.altinn.info", "")]
    [InlineData("", Token)]
    public async Task Does_nothing_without_a_token_or_a_site_for_the_environment(string backOfficeHost, string token)
    {
        RecordingHandler handler = new(HttpStatusCode.NoContent);

        bool purged = await CreateService(handler, backOfficeHost, token).PurgeAsync();

        Assert.False(purged);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Throws_when_the_frontend_refuses()
    {
        RecordingHandler handler = new(HttpStatusCode.Unauthorized);

        await Assert.ThrowsAsync<HttpRequestException>(
            () => CreateService(handler, "https://cms.at22.altinn.info", Token).PurgeAsync());
    }

    private static GlobalDataCachePurgeService CreateService(HttpMessageHandler handler, string backOfficeHost, string token)
    {
        IConfiguration config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Umbraco:CMS:Security:BackOfficeHost"] = backOfficeHost,
            })
            .Build();
        CloudflareOptions options = new()
        {
            GlobalDataPurgeToken = token,
            SiteBaseUrls = new() { ["at22"] = "https://info.at22.altinn.cloud" },
        };
        return new GlobalDataCachePurgeService(
            new HttpClient(handler),
            new EnvironmentResolver(config),
            new StaticOptionsMonitor(options),
            NullLogger<GlobalDataCachePurgeService>.Instance);
    }

    private sealed class RecordingHandler(HttpStatusCode status) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request);
            return Task.FromResult(new HttpResponseMessage(status));
        }
    }

    private sealed class StaticOptionsMonitor(CloudflareOptions value) : IOptionsMonitor<CloudflareOptions>
    {
        public CloudflareOptions CurrentValue => value;
        public CloudflareOptions Get(string? name) => value;
        public IDisposable? OnChange(Action<CloudflareOptions, string?> listener) => null;
    }
}

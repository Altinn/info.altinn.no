using Infoportal.Cms.CachePurge;
using Infoportal.Cms.CachePurge.Services;
using Infoportal.Cms.Hosting.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.CachePurge;

public class FallbackLogTests
{
    [Theory]
    [InlineData("http://localhost:43450", "No site address is configured")]
    [InlineData("http://cms.local.altinn.localhost:43450", "No URL or rule for content")]
    public void Content_without_a_URL_or_rule_purges_everything_and_logs_why(string backOfficeHost, string expected)
    {
        var log = new MessageLog();
        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new("Umbraco:CMS:Security:BackOfficeHost", backOfficeHost)])
            .Build();
        var options = new LocalSite();
        // Without an Umbraco context, no content has a URL.
        var urls = new ContentUrlResolver(
            null!, options, new EnvironmentResolver(configuration), NullLogger<ContentUrlResolver>.Instance);
        var resolver = new AffectedUrlResolver(urls, null!, new ContentChangeTracker(), SharedBlocksTests.Create(null), options, log);
        var type = new ContentType(new DefaultShortStringHelper(new DefaultShortStringHelperConfig()), -1) { Alias = "urlBlock" };

        AffectedUrlSet affected = resolver.Resolve(new Content("Test", -1, type), CachePurgeReason.Publish);

        Assert.True(affected.ForcePurgeEverything);
        Assert.StartsWith(expected, Assert.Single(log.Messages));
    }

    private sealed class LocalSite : IOptionsMonitor<CloudflareOptions>
    {
        public CloudflareOptions CurrentValue { get; } = new() { SiteBaseUrls = new() { ["local"] = "https://local.example" } };

        public CloudflareOptions Get(string? name) => CurrentValue;

        public IDisposable? OnChange(Action<CloudflareOptions, string?> listener) => null;
    }

    private sealed class MessageLog : ILogger<AffectedUrlResolver>
    {
        public List<string> Messages { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Messages.Add(formatter(state, exception));
    }
}

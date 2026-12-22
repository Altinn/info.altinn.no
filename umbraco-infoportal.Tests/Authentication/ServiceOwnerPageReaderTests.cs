using Infoportal.Cms.Authentication.Models;
using Infoportal.Cms.Authentication.Services;
using NSubstitute;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Scoping;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.Navigation;
using Umbraco.Cms.Core.Web;

namespace Infoportal.Cms.Tests.Authentication;

public class ServiceOwnerPageReaderTests
{
    private static readonly Guid Root = Guid.NewGuid();

    private readonly IDocumentNavigationQueryService _navigation = Substitute.For<IDocumentNavigationQueryService>();
    private readonly IPublishedContentCache _cache = Substitute.For<IPublishedContentCache>();
    private readonly IUmbracoContextFactory _umbracoContexts = Substitute.For<IUmbracoContextFactory>();
    private readonly ICoreScopeProvider _scopes = Substitute.For<ICoreScopeProvider>();
    private readonly List<Guid> _pageKeys = [];

    public ServiceOwnerPageReaderTests()
    {
        _navigation.TryGetRootKeys(out Arg.Any<IEnumerable<Guid>>())
            .Returns(call => { call[0] = new[] { Root }; return true; });
        _navigation.TryGetDescendantsKeysOfType(Root, ServiceOwnerPageReader.ProviderPageAlias, out Arg.Any<IEnumerable<Guid>>())
            .Returns(call => { call[2] = _pageKeys; return true; });
    }

    private async Task<IReadOnlyList<ServiceOwnerPage>> ReadAsync()
    {
        var languages = Substitute.For<ILanguageService>();
        languages.GetDefaultIsoCodeAsync().Returns("nb");
        return await new ServiceOwnerPageReader(_navigation, _cache, languages, _umbracoContexts, _scopes).ReadPublishedAsync();
    }

    // Built before Returns: configuring a substitute inside another's Returns confuses NSubstitute.
    private void Published(int id, string acronym, Dictionary<string, string> names)
    {
        var key = Guid.NewGuid();
        var page = Page(id, key, acronym, names);
        _cache.GetByIdAsync(key, false).Returns(page);
        _pageKeys.Add(key);
    }

    private void Unpublished()
    {
        var key = Guid.NewGuid();
        _cache.GetByIdAsync(key, false).Returns((IPublishedContent?)null);
        _pageKeys.Add(key);
    }

    [Fact]
    public async Task Only_published_pages_are_read_with_their_trimmed_acronym_inside_an_UmbracoContext_and_a_scope()
    {
        Published(9518, " brg ", new() { ["nb"] = "Brønnøysundregistrene", ["en"] = "The Brønnøysund Register Centre" });
        Unpublished();

        var page = Assert.Single(await ReadAsync());

        Assert.Equal((9518, "Brønnøysundregistrene", "brg"), (page.Id, page.Name, page.Acronym));
        _umbracoContexts.Received(1).EnsureUmbracoContext();
        _scopes.ReceivedWithAnyArgs(1).CreateCoreScope();
    }

    [Fact]
    public async Task A_page_without_the_default_language_gets_its_name_in_another()
    {
        Published(12485, "elh", new() { ["en"] = "Elhub" });

        Assert.Equal("Elhub", Assert.Single(await ReadAsync()).Name);
    }

    private static IPublishedContent Page(int id, Guid key, string acronym, Dictionary<string, string> names)
    {
        var property = Substitute.For<IPublishedProperty>();
        property.GetSourceValue(Arg.Any<string?>(), Arg.Any<string?>()).Returns(acronym);

        var content = Substitute.For<IPublishedContent>();
        content.Id.Returns(id);
        content.Key.Returns(key);
        content.Name.Returns(string.Empty);
        content.Cultures.Returns(names.ToDictionary(
            entry => entry.Key,
            entry => new PublishedCultureInfo(entry.Key, entry.Value, "segment", DateTime.UtcNow)));
        content.GetProperty(ServiceOwnerPageReader.ProviderAcronymAlias).Returns(property);
        return content;
    }
}

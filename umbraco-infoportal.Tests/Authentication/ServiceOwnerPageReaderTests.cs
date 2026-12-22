using Infoportal.Cms.Authentication.Services;
using NSubstitute;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.Navigation;

namespace Infoportal.Cms.Tests.Authentication;

public class ServiceOwnerPageReaderTests
{
    private static readonly Guid Root = Guid.NewGuid();
    private static readonly Guid Published = Guid.NewGuid();
    private static readonly Guid Unpublished = Guid.NewGuid();

    [Fact]
    public async Task Only_published_pages_are_read_with_their_published_acronym()
    {
        var navigation = Substitute.For<IDocumentNavigationQueryService>();
        navigation.TryGetRootKeys(out Arg.Any<IEnumerable<Guid>>())
            .Returns(call => { call[0] = new[] { Root }; return true; });
        navigation.TryGetDescendantsKeysOfType(Root, ServiceOwnerPageReader.ProviderPageAlias, out Arg.Any<IEnumerable<Guid>>())
            .Returns(call => { call[2] = new[] { Published, Unpublished }; return true; });

        var publishedPage = Page(9518, Published, "Brønnøysundregistrene", " brg ");
        var cache = Substitute.For<IPublishedContentCache>();
        cache.GetByIdAsync(Published, false).Returns(publishedPage);
        cache.GetByIdAsync(Unpublished, false).Returns((IPublishedContent?)null);

        var languages = Substitute.For<ILanguageService>();
        languages.GetDefaultIsoCodeAsync().Returns("nb");

        var pages = await new ServiceOwnerPageReader(navigation, cache, languages).ReadPublishedAsync();

        var page = Assert.Single(pages);
        Assert.Equal((9518, Published, "Brønnøysundregistrene", "brg"), (page.Id, page.Key, page.Name, page.Acronym));
    }

    private static IPublishedContent Page(int id, Guid key, string name, string acronym)
    {
        var property = Substitute.For<IPublishedProperty>();
        property.GetSourceValue(Arg.Any<string?>(), Arg.Any<string?>()).Returns(acronym);

        var content = Substitute.For<IPublishedContent>();
        content.Id.Returns(id);
        content.Key.Returns(key);
        content.Name.Returns(string.Empty);
        content.Cultures.Returns(new Dictionary<string, PublishedCultureInfo>
        {
            ["nb"] = new("nb", name, "segment", DateTime.UtcNow),
        });
        content.GetProperty(ServiceOwnerPageReader.ProviderAcronymAlias).Returns(property);
        return content;
    }
}

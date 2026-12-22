using Infoportal.Cms.Authentication.Models;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.Navigation;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// Reads the service owner pages from the published cache. Only published values count, as the editors of a service
/// owner can save drafts of its page, and a draft acronym must not decide which page a new group starts at.
/// </summary>
public class ServiceOwnerPageReader : IServiceOwnerPageReader
{
    public const string ProviderPageAlias = "providerPage";
    public const string ProviderAcronymAlias = "providerAcronym";

    private readonly IDocumentNavigationQueryService _navigation;
    private readonly IPublishedContentCache _contentCache;
    private readonly ILanguageService _languageService;

    public ServiceOwnerPageReader(
        IDocumentNavigationQueryService navigation,
        IPublishedContentCache contentCache,
        ILanguageService languageService)
    {
        _navigation = navigation;
        _contentCache = contentCache;
        _languageService = languageService;
    }

    public async Task<IReadOnlyList<ServiceOwnerPage>> ReadPublishedAsync()
    {
        var culture = await _languageService.GetDefaultIsoCodeAsync();
        List<ServiceOwnerPage> pages = [];
        foreach (var key in ProviderPageKeys())
        {
            var content = await _contentCache.GetByIdAsync(key, preview: false);
            if (content is not null)
            {
                pages.Add(ToServiceOwnerPage(content, culture));
            }
        }

        return pages;
    }

    private IEnumerable<Guid> ProviderPageKeys() =>
        _navigation.TryGetRootKeys(out var rootKeys)
            ? rootKeys.SelectMany(ProviderPageKeysUnder)
            : [];

    private IEnumerable<Guid> ProviderPageKeysUnder(Guid rootKey) =>
        _navigation.TryGetDescendantsKeysOfType(rootKey, ProviderPageAlias, out var keys) ? keys : [];

    private static ServiceOwnerPage ToServiceOwnerPage(IPublishedContent content, string culture) =>
        new(
            content.Id,
            content.Key,
            NameIn(content, culture),
            (content.GetProperty(ProviderAcronymAlias)?.GetSourceValue() as string)?.Trim());

    // Outside a request for a page there is no culture to read a varying page's name in.
    private static string NameIn(IPublishedContent content, string culture) =>
        content.Cultures.TryGetValue(culture, out var cultureInfo) && !string.IsNullOrEmpty(cultureInfo.Name)
            ? cultureInfo.Name
            : content.Name;
}

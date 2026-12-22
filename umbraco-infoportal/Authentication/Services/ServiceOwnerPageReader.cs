using Infoportal.Cms.Authentication.Models;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Scoping;
using Umbraco.Cms.Core.Services.Navigation;
using Umbraco.Cms.Core.Web;

namespace Infoportal.Cms.Authentication.Services;

/// <summary>
/// Reads the service owner pages from the published cache, so that a page and its acronym count only once published.
/// </summary>
public class ServiceOwnerPageReader : IServiceOwnerPageReader
{
    public const string ProviderPageAlias = "providerPage";
    public const string ProviderAcronymAlias = "providerAcronym";

    private readonly IDocumentNavigationQueryService _navigation;
    private readonly IPublishedContentCache _contentCache;
    private readonly ILanguageService _languageService;
    private readonly IUmbracoContextFactory _umbracoContextFactory;
    private readonly ICoreScopeProvider _scopeProvider;

    public ServiceOwnerPageReader(
        IDocumentNavigationQueryService navigation,
        IPublishedContentCache contentCache,
        ILanguageService languageService,
        IUmbracoContextFactory umbracoContextFactory,
        ICoreScopeProvider scopeProvider)
    {
        _navigation = navigation;
        _contentCache = contentCache;
        _languageService = languageService;
        _umbracoContextFactory = umbracoContextFactory;
        _scopeProvider = scopeProvider;
    }

    public async Task<IReadOnlyList<ServiceOwnerPage>> ReadPublishedAsync()
    {
        var culture = await _languageService.GetDefaultIsoCodeAsync();

        // The published cache needs an UmbracoContext and an ambient scope, and the Entra callback has neither.
        using var umbracoContext = _umbracoContextFactory.EnsureUmbracoContext();
        using var scope = _scopeProvider.CreateCoreScope(autoComplete: true);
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

    // Outside a request for a page there is no culture to read a varying page's name in, so the default language's
    // name is used, or else the first other language's that has one.
    private static string NameIn(IPublishedContent content, string culture) =>
        content.Cultures
            .OrderBy(entry => entry.Key == culture ? 0 : 1)
            .Select(entry => entry.Value.Name)
            .FirstOrDefault(name => !string.IsNullOrEmpty(name))
        ?? content.Name;
}

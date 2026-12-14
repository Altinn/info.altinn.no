using System.Text.Json;
using Infoportal.Cms.EditorGuides.Models;
using Infoportal.Cms.PropertyConversions.Services;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services.Navigation;

namespace Infoportal.Cms.EditorGuides.Services;

/// <summary>
/// Reads the published guides in the editor guide folders at the root of the content tree, regardless of the user's
/// start nodes, so that users who cannot browse the folders can still read the guides meant for them.
/// </summary>
public class EditorGuideReader
{
    private readonly IDocumentNavigationQueryService _navigation;
    private readonly IPublishedContentCache _contentCache;
    private readonly MarkupFilter _markupFilter;

    public EditorGuideReader(
        IDocumentNavigationQueryService navigation,
        IPublishedContentCache contentCache,
        MarkupFilter markupFilter)
    {
        _navigation = navigation;
        _contentCache = contentCache;
        _markupFilter = markupFilter;
    }

    public async Task<IReadOnlyList<EditorGuide>> GetGuidesForAsync(IReadOnlySet<string> audiences)
    {
        List<EditorGuide> guides = [];
        if (audiences.Count == 0)
        {
            return guides;
        }

        foreach (Guid key in GuideKeysInTreeOrder())
        {
            IPublishedContent? content = await _contentCache.GetByIdAsync(key);
            if (content is null)
            {
                continue;
            }

            EditorGuide guide = ToGuide(content);
            if (guide.Audiences.Any(audiences.Contains))
            {
                guides.Add(guide);
            }
        }

        return guides;
    }

    /// <summary>A guide's body markup as the reader shows it, with internal links and images resolved.</summary>
    public string ToHtml(string? markup) => _markupFilter.FilterMarkup(markup ?? string.Empty) ?? string.Empty;

    /// <summary>The markup of a rich text value as stored, which is JSON with the markup and its blocks.</summary>
    public static string ExtractMarkup(object? sourceValue)
    {
        if (sourceValue is not string source || string.IsNullOrWhiteSpace(source))
        {
            return string.Empty;
        }

        if (!source.TrimStart().StartsWith('{'))
        {
            return source;
        }

        using JsonDocument document = JsonDocument.Parse(source);
        return document.RootElement.TryGetProperty("markup", out JsonElement markup)
            ? markup.GetString() ?? string.Empty
            : string.Empty;
    }

    public static IReadOnlyCollection<string> ParseAudiences(object? value) => value switch
    {
        IEnumerable<string> values => values.ToArray(),
        string json when json.TrimStart().StartsWith('[') => JsonSerializer.Deserialize<string[]>(json) ?? [],
        string single when !string.IsNullOrWhiteSpace(single) => [single],
        _ => [],
    };

    /// <summary>Whether a true/false value as stored is switched on, which Umbraco stores as 1 or 0.</summary>
    public static bool IsSwitchedOn(object? value) => value switch
    {
        bool on => on,
        int number => number == 1,
        long number => number == 1,
        string text => text.Trim() is "1" || bool.TryParse(text, out bool on) && on,
        _ => false,
    };

    private IEnumerable<Guid> GuideKeysInTreeOrder()
    {
        if (!_navigation.TryGetRootKeysOfType(EditorGuideContentTypes.Folder, out IEnumerable<Guid> folderKeys))
        {
            return [];
        }

        return folderKeys.SelectMany(GuideKeysIn);
    }

    private IEnumerable<Guid> GuideKeysIn(Guid folderKey)
        => _navigation.TryGetChildrenKeysOfType(folderKey, EditorGuideContentTypes.Guide, out IEnumerable<Guid> keys)
            ? keys
            : [];

    private EditorGuide ToGuide(IPublishedContent content)
    {
        object? audiences = content.GetProperty(EditorGuideContentTypes.AudienceProperty)?.GetSourceValue();
        object? body = content.GetProperty(EditorGuideContentTypes.BodyProperty)?.GetSourceValue();
        object? tableOfContents = content.GetProperty(EditorGuideContentTypes.TableOfContentsProperty)?.GetSourceValue();
        string html = ToHtml(ExtractMarkup(body));

        return new EditorGuide(
            content.Key,
            content.Name,
            ParseAudiences(audiences),
            html,
            IsSwitchedOn(tableOfContents),
            content.UpdateDate);
    }
}

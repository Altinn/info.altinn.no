namespace Infoportal.Cms.EditorGuides.Models;

public record EditorGuide(
    Guid Key,
    string Name,
    IReadOnlyCollection<string> Audiences,
    string Html,
    bool ShowTableOfContents,
    DateTime UpdateDate);

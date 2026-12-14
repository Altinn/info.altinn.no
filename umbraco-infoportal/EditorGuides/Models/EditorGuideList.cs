namespace Infoportal.Cms.EditorGuides.Models;

public record EditorGuideList(IReadOnlyCollection<string> ViewerAudiences, IReadOnlyList<EditorGuide> Guides);

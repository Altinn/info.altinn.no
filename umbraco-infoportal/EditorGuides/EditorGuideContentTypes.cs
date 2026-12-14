namespace Infoportal.Cms.EditorGuides;

/// <summary>
/// The document types of the editor guides, which are read in the backoffice only and never shown on the site.
/// </summary>
public static class EditorGuideContentTypes
{
    public const string Folder = "editorGuideFolder";
    public const string Guide = "editorGuide";

    public const string AudienceProperty = "audience";
    public const string BodyProperty = "mainBody";
    public const string TableOfContentsProperty = "showTableOfContents";

    public static bool Contains(string contentTypeAlias)
        => contentTypeAlias.Equals(Folder, StringComparison.OrdinalIgnoreCase)
           || contentTypeAlias.Equals(Guide, StringComparison.OrdinalIgnoreCase);
}

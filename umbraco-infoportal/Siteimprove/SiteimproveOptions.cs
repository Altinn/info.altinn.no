namespace Infoportal.Cms.Siteimprove;

public class SiteimproveOptions
{
    public const string SectionName = "Siteimprove";

    /// <summary>
    /// The site Siteimprove crawls. Pages are looked up there by their path, also from test environments, whose own
    /// frontends Siteimprove does not know.
    /// </summary>
    public string PublicUrl { get; set; } = string.Empty;
}

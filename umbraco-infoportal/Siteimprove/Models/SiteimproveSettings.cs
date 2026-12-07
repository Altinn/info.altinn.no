namespace Infoportal.Cms.Siteimprove.Models;

/// <param name="UmbracoVersion">The version the Content Assistant reports as its platform.</param>
/// <param name="SourceHost">
/// The site the findings come from, when that is not the environment the editor is in; null in prod.
/// </param>
public sealed record SiteimproveSettings(string UmbracoVersion, string? SourceHost);

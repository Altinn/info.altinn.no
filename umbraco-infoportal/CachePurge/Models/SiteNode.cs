namespace Infoportal.Cms.CachePurge.Models;

// A page as the full purge plans it. PageCount includes the page and everything below it. Children are read only when
// the planner has to split the page's subtree.
public record SiteNode(IReadOnlyList<string> Urls, int PageCount, Func<IReadOnlyList<SiteNode>> Children);

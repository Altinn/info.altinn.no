using Umbraco.Cms.Core;
using Umbraco.Cms.Infrastructure.Scoping;

namespace Infoportal.Cms.AlphabeticalSorting.Services;

/// <summary>
/// Finds the nodes that <see cref="SortingRules"/> say keep their children in alphabetical order.
/// </summary>
public class SortedParentFinder
{
    // Only nodes with children, and none in the recycle bin. Matching the path of "Delte blokker" includes the
    // node itself, since a node's path ends with its own id.
    private const string SortedParentsSql = """
        SELECT n.id
        FROM umbracoNode n
        JOIN umbracoContent c ON c.nodeId = n.id
        JOIN cmsContentType ct ON ct.nodeId = c.contentTypeId
        WHERE n.nodeObjectType = @0
          AND n.trashed = 0
          AND n.uniqueId NOT IN (@1)
          AND (
            ct.alias IN (@2)
            OR (ct.alias IN (@3)
                AND ',' + n.path + ',' LIKE
                    '%,' + (SELECT CAST(id AS varchar(11)) FROM umbracoNode WHERE uniqueId = @4) + ',%')
          )
          AND EXISTS (SELECT 1 FROM umbracoNode child WHERE child.parentId = n.id AND child.trashed = 0)
        ORDER BY n.level, n.id
        """;

    private readonly IScopeProvider _scopeProvider;

    public SortedParentFinder(IScopeProvider scopeProvider)
    {
        _scopeProvider = scopeProvider;
    }

    public List<int> FindSortedParentIds()
    {
        using IScope scope = _scopeProvider.CreateScope(autoComplete: true);
        return scope.Database.Fetch<int>(
            SortedParentsSql,
            Constants.ObjectTypes.Document,
            SortingRules.Exceptions,
            SortingRules.SortedTypes,
            SortingRules.SharedBlocksFolderTypes,
            SortingRules.SharedBlocksKey);
    }
}

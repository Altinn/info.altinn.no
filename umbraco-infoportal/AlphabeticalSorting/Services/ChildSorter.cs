using Infoportal.Cms.AlphabeticalSorting.Models;
using NPoco.DatabaseTypes;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.Entities;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Infrastructure.Scoping;

namespace Infoportal.Cms.AlphabeticalSorting.Services;

/// <summary>
/// Puts the children of a node in alphabetical order, published or not, as an editor would with "Sort children".
/// </summary>
public class ChildSorter
{
    // The database orders the names, because .NET on Linux cannot compare as this Windows collation does: it ignores
    // hyphens, so "Aksjeloven" comes before "A-opplysningsloven", and it reads "Aa" as "aa", not as "å".
    private const string ChildrenInAlphabeticalOrderSql = """
        SELECT id AS Id, sortOrder AS SortOrder
        FROM umbracoNode
        WHERE parentId = @0 AND nodeObjectType = @1
        ORDER BY text COLLATE Norwegian_100_CI_AS, sortOrder, id
        """;

    private readonly IEntityService _entityService;
    private readonly IContentService _contentService;
    private readonly IScopeProvider _scopeProvider;

    public ChildSorter(IEntityService entityService, IContentService contentService, IScopeProvider scopeProvider)
    {
        _entityService = entityService;
        _contentService = contentService;
        _scopeProvider = scopeProvider;
    }

    /// <summary>
    /// Whether the database can order names in Norwegian. SQLite, which runs locally, cannot.
    /// </summary>
    public bool DatabaseCanSortInNorwegian()
    {
        using IScope scope = _scopeProvider.CreateScope(autoComplete: true);
        return scope.SqlContext.DatabaseType is SqlServerDatabaseType;
    }

    public SortOutcome SortChildrenOf(Guid parentKey)
    {
        IEntitySlim? parent = _entityService.Get(parentKey, UmbracoObjectTypes.Document);
        if (parent is null || parent.Trashed)
        {
            return SortOutcome.ParentNotFound;
        }

        List<ChildPosition> alphabetical = ChildrenInAlphabeticalOrder(parent.Id);
        if (IsInCurrentOrder(alphabetical))
        {
            return SortOutcome.AlreadySorted;
        }

        // Sort, unlike SortChildren, raises ContentSortedNotification, which purges the parent's listing from the cache.
        OperationResult result = _contentService.Sort(alphabetical.Select(child => child.Id));
        return result.Success ? SortOutcome.Sorted : SortOutcome.Failed;
    }

    private List<ChildPosition> ChildrenInAlphabeticalOrder(int parentId)
    {
        using IScope scope = _scopeProvider.CreateScope(autoComplete: true);
        return scope.Database.Fetch<ChildPosition>(
            ChildrenInAlphabeticalOrderSql, parentId, Constants.ObjectTypes.Document);
    }

    private static bool IsInCurrentOrder(List<ChildPosition> alphabetical) =>
        alphabetical.SequenceEqual(alphabetical.OrderBy(child => child.SortOrder).ThenBy(child => child.Id));
}

using Infoportal.Cms.AlphabeticalSorting.Models;
using Infoportal.Cms.CachePurge.Services;
using NPoco.DatabaseTypes;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Infrastructure.Scoping;

namespace Infoportal.Cms.AlphabeticalSorting.Services;

/// <summary>
/// Puts the children of a node in alphabetical order, published or not.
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

    private readonly IContentService _contentService;
    private readonly IScopeProvider _scopeProvider;
    private readonly IServiceScopeFactory _serviceScopeFactory;

    public ChildSorter(
        IContentService contentService,
        IScopeProvider scopeProvider,
        IServiceScopeFactory serviceScopeFactory)
    {
        _contentService = contentService;
        _scopeProvider = scopeProvider;
        _serviceScopeFactory = serviceScopeFactory;
    }

    /// <summary>
    /// Whether the database can order names in Norwegian. SQLite, which runs locally, cannot.
    /// </summary>
    public bool DatabaseCanSortInNorwegian()
    {
        using IScope scope = _scopeProvider.CreateScope(autoComplete: true);
        return scope.SqlContext.DatabaseType is SqlServerDatabaseType;
    }

    public SortOutcome SortChildrenOf(int parentId)
    {
        List<ChildPosition> alphabetical = ChildrenInAlphabeticalOrder(parentId);
        if (IsInCurrentOrder(alphabetical))
        {
            return SortOutcome.AlreadySorted;
        }

        // SortChildren updates the sort order in one statement. Sort would save every child whose position changes,
        // with the system user as its last editor, and raise Published for each, which purges and reindexes it.
        OperationResult result = _contentService.SortChildren(parentId, alphabetical.Select(child => child.Id).ToList());
        if (!result.Success)
        {
            return SortOutcome.Failed;
        }

        PurgeListingOf(parentId);
        return SortOutcome.Sorted;
    }

    private List<ChildPosition> ChildrenInAlphabeticalOrder(int parentId)
    {
        using IScope scope = _scopeProvider.CreateScope(autoComplete: true);
        return scope.Database.Fetch<ChildPosition>(
            ChildrenInAlphabeticalOrderSql, parentId, Constants.ObjectTypes.Document);
    }

    private static bool IsInCurrentOrder(List<ChildPosition> alphabetical) =>
        alphabetical.SequenceEqual(alphabetical.OrderBy(child => child.SortOrder).ThenBy(child => child.Id));

    // SortChildren raises no ContentSortedNotification, so the handler that purges a sorted parent does not run.
    private void PurgeListingOf(int parentId)
    {
        IContent? parent = _contentService.GetById(parentId);
        if (parent is null)
        {
            return;
        }

        using IServiceScope scope = _serviceScopeFactory.CreateScope();
        scope.ServiceProvider.GetRequiredService<CachePurgeDispatcher>().Dispatch([parent], CachePurgeReason.Sort);
    }
}

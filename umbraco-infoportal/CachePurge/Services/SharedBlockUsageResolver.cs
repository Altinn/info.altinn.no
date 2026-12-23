using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.CachePurge.Services;

// A shared block is a node in a block folder that pages show through a picker, a block or a link. Umbraco gives it a
// URL like any node under the start page, but no visitor reads that URL: the pages that show the block are what
// change when it is published. Umbraco tracks those references.
public class SharedBlockUsageResolver
{
    public static readonly string[] BlockFolderTypes = ["sysContentAssetFolder", "sysContentFolder"];

    // A block can be shown through another block, such as a block picker in a block folder.
    private const int MaxDepth = 3;
    private const int PageSize = 500;

    private readonly ITrackedReferencesService _trackedReferences;
    private readonly IContentService _contentService;
    private readonly ContentUrlResolver _urlResolver;
    private readonly ILogger<SharedBlockUsageResolver> _logger;

    public SharedBlockUsageResolver(
        ITrackedReferencesService trackedReferences,
        IContentService contentService,
        ContentUrlResolver urlResolver,
        ILogger<SharedBlockUsageResolver> logger)
    {
        _trackedReferences = trackedReferences;
        _contentService = contentService;
        _urlResolver = urlResolver;
        _logger = logger;
    }

    // A trashed block is no longer in its folder, so it falls back to the purge of a node with no URL.
    public bool IsSharedBlock(IContent content)
    {
        int[] ancestorIds = content.Path.Split(',')
            .Select(int.Parse)
            .Where(id => id > 0 && id != content.Id)
            .ToArray();

        return ancestorIds.Length > 0 && _contentService.GetByIds(ancestorIds)
            .Any(ancestor => BlockFolderTypes.Contains(ancestor.ContentType.Alias, StringComparer.OrdinalIgnoreCase));
    }

    // Null when the references could not be read.
    public IReadOnlyCollection<string>? GetUrlsOfPagesShowing(IContent block)
    {
        HashSet<string> urls = new(StringComparer.Ordinal);
        HashSet<Guid> visited = [block.Key];

        try
        {
            CollectUrlsOfPagesReferencing(block.Key, depth: 1, visited, urls);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Could not read the references to content {ContentId} ({Alias})",
                block.Id, block.ContentType.Alias);
            return null;
        }

        return urls;
    }

    private void CollectUrlsOfPagesReferencing(Guid key, int depth, HashSet<Guid> visited, HashSet<string> urls)
    {
        foreach (Guid referencingKey in GetReferencingDocumentKeys(key))
        {
            if (!visited.Add(referencingKey)) continue;

            IContent? referencing = _contentService.GetById(referencingKey);
            if (referencing is null || !referencing.Published) continue;

            if (!IsSharedBlock(referencing))
            {
                urls.UnionWith(_urlResolver.GetUrlsForAllCultures(referencing));
            }
            else if (depth < MaxDepth)
            {
                CollectUrlsOfPagesReferencing(referencingKey, depth + 1, visited, urls);
            }
        }
    }

    // The notification handlers are synchronous, and ASP.NET Core has no synchronization context to deadlock on.
    private List<Guid> GetReferencingDocumentKeys(Guid key)
    {
        List<Guid> keys = [];
        long skip = 0;
        long total;
        do
        {
            var page = _trackedReferences
                .GetPagedRelationsForItemAsync(key, skip, PageSize, filterMustBeIsDependency: false)
                .GetAwaiter().GetResult();
            List<RelationItemModel> items = page.Items.ToList();
            if (items.Count == 0) break;

            total = page.Total;
            skip += items.Count;
            keys.AddRange(items
                .Where(item => item.NodeType == Constants.ReferenceType.Document)
                .Select(item => item.NodeKey));
        } while (skip < total);

        return keys;
    }
}

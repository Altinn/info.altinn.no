using Infoportal.Cms.AlphabeticalSorting.Services;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.CachePurge.Services;

/// <summary>
/// "Delte blokker" and what is below it. A change that stays in here purges nothing: editors publish the pages that use
/// a block when they change it, and a block shows nothing at an address of its own.
/// </summary>
public class SharedBlocks
{
    private readonly IContentService _contentService;

    public SharedBlocks(IContentService contentService)
    {
        _contentService = contentService;
    }

    public bool Contains(string path)
    {
        IContent? root = _contentService.GetById(SortingRules.SharedBlocksKey);
        return root is not null && (path + ",").StartsWith(root.Path + ",", StringComparison.Ordinal);
    }

    /// <summary>
    /// Whether a block was moved between folders here, or restored to one. Content from elsewhere was on the site.
    /// </summary>
    public bool ContainsMove(string originalPath, string newPath) =>
        Contains(newPath) && (Contains(originalPath) || IsInRecycleBin(originalPath));

    private static bool IsInRecycleBin(string path) =>
        path.StartsWith($"{Constants.System.RootString},{Constants.System.RecycleBinContentString},", StringComparison.Ordinal);
}

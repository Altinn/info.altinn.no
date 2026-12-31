namespace Infoportal.Cms.CachePurge.Models;

public class ReturnedAddresses
{
    // Those of the pages that came back, and of the pages that list them.
    public HashSet<string> Urls { get; } = new(StringComparer.Ordinal);

    // The pages whose whole subtree is in Urls, such as the help section, which is read only once.
    public HashSet<int> SubtreesRead { get; } = [];

    // Sections that are too large to look up every page in.
    public HashSet<Guid> Sections { get; } = [];
}

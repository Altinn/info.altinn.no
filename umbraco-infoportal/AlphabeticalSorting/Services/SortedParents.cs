namespace Infoportal.Cms.AlphabeticalSorting.Services;

/// <summary>
/// The nodes whose children are kept in alphabetical order, read from the embedded file
/// Resources/alphabetically-sorted-parents.csv. Each line is the node's key, its name and its document type; only the
/// key is used, the rest is there for people who read the file.
/// </summary>
public static class SortedParents
{
    private const string ResourceName = "Infoportal.Cms.AlphabeticalSorting.Resources.alphabetically-sorted-parents.csv";

    private static readonly Lazy<IReadOnlyList<Guid>> Keys = new(Load);

    public static IReadOnlyList<Guid> All => Keys.Value;

    private static IReadOnlyList<Guid> Load()
    {
        using Stream stream = typeof(SortedParents).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException(
                $"Embedded resource not found: {ResourceName}. " +
                "Ensure the file is included as <EmbeddedResource> in the .csproj.");

        using var reader = new StreamReader(stream);
        return ReadLines(reader).Where(line => line.Length > 0).Select(ParseKey).ToList();
    }

    private static IEnumerable<string> ReadLines(TextReader reader)
    {
        while (reader.ReadLine() is { } line)
        {
            yield return line.Trim();
        }
    }

    private static Guid ParseKey(string line)
    {
        int comma = line.IndexOf(',');
        return Guid.Parse(comma < 0 ? line : line[..comma]);
    }
}

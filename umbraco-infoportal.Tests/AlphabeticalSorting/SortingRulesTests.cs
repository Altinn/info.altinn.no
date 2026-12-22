using System.Xml.Linq;
using Infoportal.Cms.AlphabeticalSorting.Services;

namespace Infoportal.Cms.Tests.AlphabeticalSorting;

// A rule that names a document type that does not exist matches nothing, and the job reports no error for it.
public class SortingRulesTests
{
    private static readonly Lazy<HashSet<string>> DocumentTypes = new(LoadDocumentTypeAliases);

    public static TheoryData<string> RuleTypes =>
        new(SortingRules.SortedTypes.Concat(SortingRules.SharedBlocksFolderTypes).Distinct());

    [Theory]
    [MemberData(nameof(RuleTypes))]
    public void Rule_names_an_existing_document_type(string alias)
    {
        Assert.True(DocumentTypes.Value.Contains(alias), $"No document type '{alias}' in uSync");
    }

    [Fact]
    public void Exceptions_are_not_the_shared_blocks_folder()
    {
        Assert.DoesNotContain(SortingRules.SharedBlocksKey, SortingRules.Exceptions);
    }

    private static HashSet<string> LoadDocumentTypeAliases() =>
        Directory.EnumerateFiles(ContentTypesDirectory(), "*.config")
            .Select(file => (string)XDocument.Load(file).Root!.Attribute("Alias")!)
            .ToHashSet(StringComparer.Ordinal);

    private static string ContentTypesDirectory()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            string path = Path.Combine(directory.FullName, "umbraco-infoportal", "uSync", "v18", "ContentTypes");
            if (Directory.Exists(path))
            {
                return path;
            }
        }

        throw new DirectoryNotFoundException("umbraco-infoportal/uSync/v18/ContentTypes not found above " + AppContext.BaseDirectory);
    }
}

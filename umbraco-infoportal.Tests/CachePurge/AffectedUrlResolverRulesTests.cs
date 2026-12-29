using System.Xml.Linq;
using Infoportal.Cms.CachePurge.Services;

namespace Infoportal.Cms.Tests.CachePurge;

// A rule that names a content type or property that does not exist never fires, and nothing reports it at runtime
// except a startup log line for the type. These tests compare the rules with the document types in uSync.
public class AffectedUrlResolverRulesTests
{
    private static readonly Lazy<Dictionary<string, ContentTypeDefinition>> ContentTypes = new(LoadContentTypes);

    public static TheoryData<string> RuleAliases => new(AffectedUrlResolver.Rules.Keys);

    [Theory]
    [MemberData(nameof(RuleAliases))]
    public void Rule_names_an_existing_content_type(string alias)
    {
        Assert.True(ContentTypes.Value.ContainsKey(alias), $"No content type '{alias}' in uSync");
    }

    [Theory]
    [MemberData(nameof(RuleAliases))]
    public void Rule_names_properties_the_content_type_has(string alias)
    {
        ContentTypeRule rule = AffectedUrlResolver.Rules[alias];
        HashSet<string> properties = PropertiesOf(alias);

        IEnumerable<string> named = rule.CrossPagePurgeOnDirtyProperties
            .Concat(rule.ForcePurgeEverythingOnDirtyProperties)
            .Concat(rule.IncludeAncestorSubtreeOnDirtyProperties)
            .Concat(rule.OutgoingPickerProperties)
            .Where(property => property != "Name");

        Assert.All(named, property => Assert.Contains(property, properties));
    }

    [Theory]
    [MemberData(nameof(RuleAliases))]
    public void Rule_names_existing_ancestor_types(string alias)
    {
        ContentTypeRule rule = AffectedUrlResolver.Rules[alias];

        foreach (string ancestor in new[] { rule.IncludeNearestAncestorOfType, rule.IncludeAncestorSubtree })
        {
            if (ancestor.Length > 0)
            {
                Assert.True(ContentTypes.Value.ContainsKey(ancestor), $"No content type '{ancestor}' in uSync");
            }
        }
    }

    [Theory]
    [InlineData("subsidyPage", "purposes")]
    [InlineData("subsidyPage", "industries")]
    [InlineData("subsidyPage", "showInNavigation")]
    [InlineData("purposePage", "showInNavigation")]
    [InlineData("industryPage", "showInNavigation")]
    [InlineData("schemaCountyPage", "externalUrl")]
    [InlineData("schemaMunicipalityPage", "externalUrl")]
    public void Changes_to_data_another_page_lists_purge_that_page(string alias, string property)
    {
        Assert.Contains(property, AffectedUrlResolver.Rules[alias].CrossPagePurgeOnDirtyProperties);
    }

    [Theory]
    [InlineData("schemaCountyPage")]
    [InlineData("schemaMunicipalityPage")]
    public void Counties_and_municipalities_purge_the_schema_page_with_the_search(string alias)
    {
        Assert.Equal("schemaPage", AffectedUrlResolver.Rules[alias].IncludeNearestAncestorOfType);
    }

    // Editors publish the pages that use a shared block when they change it. The README says more, under "Shared blocks
    // and the cache".
    [Fact]
    public void Blocks_have_no_rules()
    {
        string[] blocks = ContentTypes.Value.Where(type => type.Value.Folder == "Blokktyper").Select(type => type.Key).ToArray();

        Assert.Contains("urlBlock", blocks);
        Assert.Empty(blocks.Where(AffectedUrlResolver.Rules.ContainsKey));
    }

    private static HashSet<string> PropertiesOf(string alias)
    {
        HashSet<string> properties = new(StringComparer.Ordinal);
        Stack<string> pending = new([alias]);
        HashSet<string> seen = new(StringComparer.OrdinalIgnoreCase);

        while (pending.TryPop(out string? current))
        {
            if (!seen.Add(current) || !ContentTypes.Value.TryGetValue(current, out ContentTypeDefinition? type))
            {
                continue;
            }

            properties.UnionWith(type.Properties);
            foreach (string composition in type.Compositions)
            {
                pending.Push(composition);
            }
        }

        return properties;
    }

    private static Dictionary<string, ContentTypeDefinition> LoadContentTypes()
    {
        Dictionary<string, ContentTypeDefinition> types = new(StringComparer.OrdinalIgnoreCase);

        foreach (string file in Directory.EnumerateFiles(ContentTypesDirectory(), "*.config"))
        {
            XElement root = XDocument.Load(file).Root!;
            string alias = (string)root.Attribute("Alias")!;
            string[] compositions = root.Descendants("Composition").Select(c => c.Value).ToArray();
            string[] properties = root.Descendants("GenericProperty").Select(p => (string)p.Element("Alias")!).ToArray();
            string folder = (string?)root.Element("Info")?.Element("Folder") ?? "";
            types[alias] = new ContentTypeDefinition(compositions, properties, folder);
        }

        return types;
    }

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

    private sealed record ContentTypeDefinition(string[] Compositions, string[] Properties, string Folder);
}

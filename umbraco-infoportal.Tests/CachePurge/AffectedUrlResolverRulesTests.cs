using System.Text.RegularExpressions;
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

    // Umbraco tracks no reference from the pages that show a node the frontend reads by type, so without a rule
    // publishing it purges nothing when it has no URL of its own.
    public static TheoryData<string> TypesTheFrontendReadsByType => new(LoadTypesTheFrontendReadsByType());

    [Theory]
    [MemberData(nameof(TypesTheFrontendReadsByType))]
    public void Types_the_frontend_reads_by_type_have_a_rule(string alias)
    {
        Assert.True(AffectedUrlResolver.Rules.ContainsKey(alias), $"No cache-purge rule for '{alias}'");
    }

    [Theory]
    [MemberData(nameof(BlockFolderTypes))]
    public void Block_folder_types_exist(string alias)
    {
        Assert.True(ContentTypes.Value.ContainsKey(alias), $"No content type '{alias}' in uSync");
    }

    public static TheoryData<string> BlockFolderTypes => new(SharedBlockUsageResolver.BlockFolderTypes);

    [Theory]
    [InlineData("banner")]
    [InlineData("consentBanner")]
    public void Banners_every_page_shows_purge_the_whole_site(string alias)
    {
        Assert.True(AffectedUrlResolver.Rules[alias].ForcePurgeEverything);
    }

    // The banner renders on every page, and nothing else purges those pages when it changes.
    [Fact]
    public void A_banner_change_on_the_start_page_purges_the_whole_site()
    {
        Assert.Contains("banner", AffectedUrlResolver.Rules["startPage"].ForcePurgeEverythingOnDirtyProperties);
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

    private static SortedSet<string> LoadTypesTheFrontendReadsByType()
    {
        string source = Path.Combine(RepositoryDirectory(), "astro-infoportal", "src");
        Regex filter = new(@"[""'`]contentType:([A-Za-z0-9]+)", RegexOptions.Compiled);

        IEnumerable<string> files = Directory.EnumerateFiles(source, "*.*", SearchOption.AllDirectories)
            .Where(file => Path.GetExtension(file) is ".ts" or ".tsx" or ".astro")
            .Where(file => !file.Contains(".test.", StringComparison.Ordinal));

        return new SortedSet<string>(files
            .SelectMany(file => filter.Matches(File.ReadAllText(file)))
            .Select(match => match.Groups[1].Value), StringComparer.Ordinal);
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
            types[alias] = new ContentTypeDefinition(compositions, properties);
        }

        return types;
    }

    private static string ContentTypesDirectory() =>
        Path.Combine(RepositoryDirectory(), "umbraco-infoportal", "uSync", "v18", "ContentTypes");

    private static string RepositoryDirectory()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            if (Directory.Exists(Path.Combine(directory.FullName, "umbraco-infoportal", "uSync", "v18", "ContentTypes")))
            {
                return directory.FullName;
            }
        }

        throw new DirectoryNotFoundException("umbraco-infoportal/uSync/v18/ContentTypes not found above " + AppContext.BaseDirectory);
    }

    private sealed record ContentTypeDefinition(string[] Compositions, string[] Properties);
}

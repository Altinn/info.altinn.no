using Infoportal.Cms.EditorGuides.Models;

namespace Infoportal.Cms.EditorGuides.Services;

/// <summary>Which guide audiences a backoffice user belongs to, from the aliases of their user groups.</summary>
public static class EditorGuideAudienceResolver
{
    private const string AdminGroup = "admin";
    private const string EditorGroup = "editor";

    // The Entra sign-in maps each umbraco-<name> app role other than the fixed ones to the group tjenester<Name>.
    private const string ServiceCatalogueGroupPrefix = "tjenester";

    public static IReadOnlySet<string> Resolve(IEnumerable<string> groupAliases)
    {
        HashSet<string> audiences = new(StringComparer.Ordinal);
        foreach (string alias in groupAliases)
        {
            audiences.UnionWith(AudiencesOf(alias));
        }

        return audiences;
    }

    private static IEnumerable<string> AudiencesOf(string groupAlias)
    {
        if (groupAlias.Equals(AdminGroup, StringComparison.OrdinalIgnoreCase))
        {
            return [EditorGuideAudience.ServiceCatalogue, EditorGuideAudience.InternalEditors];
        }

        if (groupAlias.Equals(EditorGroup, StringComparison.OrdinalIgnoreCase))
        {
            return [EditorGuideAudience.InternalEditors];
        }

        if (groupAlias.StartsWith(ServiceCatalogueGroupPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return [EditorGuideAudience.ServiceCatalogue];
        }

        return [];
    }
}

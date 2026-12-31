using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;

namespace Infoportal.Cms.CachePurge.Services;

// ForcePurgeEverything → purge the whole site gradually, ignoring Urls.
public record AffectedUrlSet(IReadOnlyCollection<string> Urls, bool ForcePurgeEverything);

public class ContentTypeRule
{
    public bool IncludeTreeParent { get; init; }
    public bool IncludeTreeSiblings { get; init; }
    public string[] OutgoingPickerProperties { get; init; } = [];
    public string[] StaticUrls { get; init; } = [];
    public bool ForcePurgeEverything { get; init; }

    // Dirty properties that escalate to a whole-site purge (globalData header/footer fields).
    public string[] ForcePurgeEverythingOnDirtyProperties { get; init; } = [];

    // Cross-page purges (parent/siblings/pickers/static) fire only when one of these is dirty, or when the page comes or goes.
    public string[] CrossPagePurgeOnDirtyProperties { get; init; } = [];

    // Enumerate the whole subtree under the nearest ancestor of this alias (inclusive of self).
    public string IncludeAncestorSubtree { get; init; } = "";

    // Dirty properties that trigger IncludeAncestorSubtree (empty = always). A page that comes or goes always does.
    public string[] IncludeAncestorSubtreeOnDirtyProperties { get; init; } = [];

    // Purge the nearest ancestor of this alias (the listing page) — unlike IncludeTreeParent
    // (first URL-bearing parent), this skips intermediate URL-bearing article levels.
    public string IncludeNearestAncestorOfType { get; init; } = "";
}

public class AffectedUrlResolver
{
    private static readonly string[] SubsidyOverviewUrls =
        ["/starte-og-drive/stotteordninger/", "/nn/starte-og-drive/stotteordningar/", "/en/start-and-run-business/support-schemes/"];

    // Astro routes that render the contact forms, with the support address each one sends to.
    public static readonly string[] ContactFormUrls =
    [
        "/hjelp/skriv-til-oss/altinn/", "/hjelp/skriv-til-oss/bedrift/",
        "/nn/hjelp/skriv-til-oss/altinn/", "/nn/hjelp/skriv-til-oss/bedrift/",
        "/en/help/write-to-us/altinn/", "/en/help/write-to-us/business/",
    ];

    // Blocks have no rules on purpose: editors publish the pages that use a shared block when they change it.
    //
    // CrossPagePurgeOnDirtyProperties lists the properties OTHER pages render about this type
    // (see astro-infoportal transformers). OrdinalIgnoreCase matches RuleMapAliasValidator.
    public static readonly Dictionary<string, ContentTypeRule> Rules = new(StringComparer.OrdinalIgnoreCase)
    {
        // Drilldown pickers drive the sidebar on every help page → enumerate the help subtree.
        ["helpStartPage"] = new ContentTypeRule
        {
            IncludeAncestorSubtree = "helpStartPage",
            IncludeAncestorSubtreeOnDirtyProperties = ["newDrilldownPages", "oldDrilldownPages"],
        },

        ["helpPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "description", "akselIcon"],
            IncludeAncestorSubtree = "helpStartPage",
            IncludeAncestorSubtreeOnDirtyProperties = ["Name", "akselIcon"],
        },

        // Name/akselIcon show in every help sidebar → subtree; description/triggerWords/altImage → helpStartPage only.
        ["helpDrilldownPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "akselIcon", "description", "triggerWords", "altImage"],
            IncludeAncestorSubtree = "helpStartPage",
            IncludeAncestorSubtreeOnDirtyProperties = ["Name", "akselIcon"],
        },

        ["schemaPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            OutgoingPickerProperties = ["subCategories"],
            StaticUrls = ["/", "/nn/", "/en/"],
            CrossPagePurgeOnDirtyProperties = ["Name", "schemaCode", "providers", "subCategories"],
        },
        ["schemaOverviewPage"] = new ContentTypeRule
        {
            StaticUrls = ["/", "/nn", "/en"],
            CrossPagePurgeOnDirtyProperties = ["recommendedSchemas"],
        },
        ["subCategoryPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            IncludeTreeSiblings = true,
            CrossPagePurgeOnDirtyProperties = ["Name"],
        },
        ["providerPage"] = new ContentTypeRule
        {
            StaticUrls = ["/skjemaoversikt/", "/nn/skjemaoversikt/", "/en/forms-overview/"],
            CrossPagePurgeOnDirtyProperties = ["Name", "providerAcronym", "providerOrgNr"],
        },
        ["categoryPage"] = new ContentTypeRule
        {
            IncludeTreeSiblings = true,
            StaticUrls = ["/skjemaoversikt/", "/nn/skjemaoversikt/", "/en/forms-overview/"],
            CrossPagePurgeOnDirtyProperties = ["Name", "icon"],
        },

        // schemaAttachmentPage: own URL only — SchemaPageTransformer doesn't render attachments.

        ["themePage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name"],
        },

        // No own URL (no transformer) — rule exists to purge the parent themePage on rename.
        ["themeContainerPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name"],
        },

        // IncludeTreeParent walks up past the URL-less themeContainerPage to the themePage.
        ["articlePage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "mainIntro"],
        },
        // themePage lists its descendant sectionArticlePages at any depth (children + grandchildren
        // as links) — purge the ancestor themePage, which IncludeTreeParent alone misses for grandchildren.
        ["sectionArticlePage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "mainIntro", "showInNavigation"],
            IncludeNearestAncestorOfType = "themePage",
        },
        ["aboutPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name"],
        },
        // The parent subsidyOverviewPage lists the schemes with the purposes and industries they are filtered by.
        ["subsidyPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "mainIntro", "purposes", "industries", "showInNavigation"],
        },
        // Purposes and industries are the filter options on subsidyOverviewPage, which is not their ancestor.
        ["purposePage"] = new ContentTypeRule
        {
            StaticUrls = SubsidyOverviewUrls,
            CrossPagePurgeOnDirtyProperties = ["Name", "showInNavigation"],
        },
        ["industryPage"] = new ContentTypeRule
        {
            StaticUrls = SubsidyOverviewUrls,
            CrossPagePurgeOnDirtyProperties = ["Name", "showInNavigation"],
        },

        // The schemaPage above lists its counties and municipalities in its search, and shows the search only when
        // it has some.
        ["schemaCountyPage"] = new ContentTypeRule
        {
            IncludeNearestAncestorOfType = "schemaPage",
            CrossPagePurgeOnDirtyProperties = ["Name", "externalUrl"],
        },
        ["schemaMunicipalityPage"] = new ContentTypeRule
        {
            IncludeNearestAncestorOfType = "schemaPage",
            CrossPagePurgeOnDirtyProperties = ["Name", "externalUrl"],
        },
        ["helpLandingPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "mainIntro"],
        },
        ["helpProcessArticlePage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "mainBody"],
        },
        ["helpQuestionPage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            CrossPagePurgeOnDirtyProperties = ["Name", "mainBody"],
        },
        // The sectionPage's "Siste nytt" block lists this archive's newest news (SectionPageTransformer
        // latestNewsBlock) → purge the ancestor sectionPage too, not just the archive + home.
        ["newsArticlePage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            StaticUrls = ["/", "/nn/", "/en/"],
            IncludeNearestAncestorOfType = "sectionPage",
            CrossPagePurgeOnDirtyProperties = ["Name", "mainIntro", "lastChanged"],
        },

        // The contact form pages carry the support address of the contactFormBlock nodes that the contactFormPage
        // picks in formTypeArea. Like other blocks, a changed contactFormBlock purges nothing until the page is published.
        ["contactFormPage"] = new ContentTypeRule
        {
            StaticUrls = ContactFormUrls,
        },

        // No gate — nearly every property feeds the archive + home renders.
        ["operationalMessageArticlePage"] = new ContentTypeRule
        {
            IncludeTreeParent = true,
            StaticUrls = ["/", "/nn/", "/en/"],
        },
    };

    private readonly ContentUrlResolver _urlResolver;
    private readonly IContentService _contentService;
    private readonly IContentChangeTracker _changeTracker;
    private readonly ILogger<AffectedUrlResolver> _logger;

    public AffectedUrlResolver(
        ContentUrlResolver urlResolver,
        IContentService contentService,
        IContentChangeTracker changeTracker,
        ILogger<AffectedUrlResolver> logger)
    {
        _urlResolver = urlResolver;
        _contentService = contentService;
        _changeTracker = changeTracker;
        _logger = logger;
    }

    public IEnumerable<string> GetOwnUrls(IContent content) => _urlResolver.GetUrlsForAllCultures(content);

    // The pages below the content that have an address in one of the languages, looked up as they are asked for.
    public IEnumerable<IContent> GetPagesBelow(IContent content, string[] cultures)
    {
        const int PageSize = 200;
        long total = 1;
        for (long page = 0; page * PageSize < total; page++)
        {
            IEnumerable<IContent> descendants = _contentService.GetPagedDescendants(content.Id, page, PageSize, out total);
            foreach (IContent descendant in descendants.Where(descendant => HasAddress(descendant, cultures)))
                yield return descendant;
        }
    }

    // Below an invariant page, which has no culture, every page follows it.
    private bool HasAddress(IContent content, string[] cultures) =>
        cultures.Contains(string.Empty)
        || content.PublishedCultures
            .Intersect(cultures, StringComparer.OrdinalIgnoreCase)
            .Any(culture => !string.IsNullOrEmpty(_urlResolver.GetContentUrl(content, culture)));

    /// <param name="subtreesRead">Pages whose whole subtree the caller already has the addresses of, which are left out.</param>
    public AffectedUrlSet Resolve(IContent content, CachePurgeReason reason, HashSet<int>? subtreesRead = null)
    {
        HashSet<string> urls = new(StringComparer.Ordinal);

        foreach (string u in _urlResolver.GetUrlsForAllCultures(content))
            urls.Add(u);

        if (Rules.TryGetValue(content.ContentType.Alias, out ContentTypeRule? matched))
        {
            if (matched.ForcePurgeEverything)
            {
                return new AffectedUrlSet(urls, ForcePurgeEverything: true);
            }

            foreach (string dirtyAlias in matched.ForcePurgeEverythingOnDirtyProperties)
            {
                if (IsDirtyAlias(content, dirtyAlias))
                {
                    _logger.LogInformation(
                        "Global property '{Alias}' dirty on content {ContentId} ({ContentType}) — escalating to a whole-site purge",
                        dirtyAlias, content.Id, content.ContentType.Alias);
                    return new AffectedUrlSet(urls, ForcePurgeEverything: true);
                }
            }
        }

        bool ruleApplied = ApplyRules(content, urls, reason, subtreesRead ?? []);

        // Removed content has no URL any more. What RemovedUrls did not find is left to expire. A page that comes back
        // was not on any page before, so it does not purge the whole site either.
        bool mayPurgeEverything = reason is not (CachePurgeReason.Unpublish or CachePurgeReason.Trash or CachePurgeReason.Return);
        if (urls.Count == 0 && !ruleApplied && mayPurgeEverything)
        {
            LogFallback(content);
            return new AffectedUrlSet(urls, ForcePurgeEverything: true);
        }

        return new AffectedUrlSet(urls, ForcePurgeEverything: false);
    }

    // Without a site address, as in local development, no content has a URL, so all content without a rule ends up here.
    private void LogFallback(IContent content)
    {
        if (string.IsNullOrWhiteSpace(_urlResolver.GetSiteBaseUrl()))
        {
            _logger.LogInformation(
                "No site address is configured for this environment, so content {ContentId} ({Alias}) has no URL and nothing is purged. This does not show what an environment with a site address purges",
                content.Id, content.ContentType.Alias);
            return;
        }

        _logger.LogInformation(
            "No URL or rule for content {ContentId} ({Alias}) — handler will purge the whole site",
            content.Id, content.ContentType.Alias);
    }

    // Returns true if a rule matched (regardless of whether it added URLs).
    private bool ApplyRules(IContent content, HashSet<string> urls, CachePurgeReason reason, HashSet<int> subtreesRead)
    {
        if (!Rules.TryGetValue(content.ContentType.Alias, out ContentTypeRule? rule))
            return false;

        // Skip cross-page actions only on a Publish with nothing listing-relevant dirty (own URLs
        // already collected). Coming, going and reordering (Return/Unpublish/Trash/Sort) always change a listing.
        if (reason == CachePurgeReason.Publish && rule.CrossPagePurgeOnDirtyProperties.Length > 0)
        {
            bool anyCrossPageDirty = false;
            foreach (string alias in rule.CrossPagePurgeOnDirtyProperties)
            {
                if (IsDirtyAlias(content, alias))
                {
                    anyCrossPageDirty = true;
                    break;
                }
            }
            if (!anyCrossPageDirty)
            {
                _logger.LogDebug(
                    "Content {ContentId} ({Alias}) — no cross-page property dirty on publish, skipping cross-page actions",
                    content.Id, content.ContentType.Alias);
                return true;
            }
        }

        string siteBaseUrl = _urlResolver.GetSiteBaseUrl();

        foreach (string staticPath in rule.StaticUrls)
        {
            urls.Add(ContentUrlResolver.CombineUrl(siteBaseUrl, staticPath));
        }

        if (rule.IncludeTreeParent && content.ParentId > 0)
        {
            // Walk up past URL-less transparent containers (e.g. themeContainerPage) to the
            // first ancestor that has URLs.
            IContent? parent = _contentService.GetById(content.ParentId);
            int safety = 8;
            while (parent != null && safety-- > 0)
            {
                List<string> parentUrls = _urlResolver.GetUrlsForAllCultures(parent).ToList();
                if (parentUrls.Count > 0)
                {
                    foreach (string u in parentUrls) urls.Add(u);
                    break;
                }
                if (parent.ParentId <= 0) break;
                parent = _contentService.GetById(parent.ParentId);
            }
        }

        if (!string.IsNullOrEmpty(rule.IncludeNearestAncestorOfType))
        {
            // The listing page renders this node at any depth; IncludeTreeParent stops at the
            // first URL-bearing parent and misses deeper listings (e.g. themePage grandchildren).
            IContent? listing = FindAncestorOfType(content, rule.IncludeNearestAncestorOfType);
            if (listing is not null)
            {
                foreach (string u in _urlResolver.GetUrlsForAllCultures(listing))
                    urls.Add(u);
            }
        }

        if (rule.IncludeTreeSiblings && content.ParentId > 0)
        {
            IEnumerable<IContent> siblings = _contentService.GetPagedChildren(
                content.ParentId, 0, int.MaxValue, out _,
                propertyAliases: null, filter: null, ordering: null);
            foreach (IContent sibling in siblings)
            {
                if (sibling.Id == content.Id) continue;
                foreach (string u in _urlResolver.GetUrlsForAllCultures(sibling))
                    urls.Add(u);
            }
        }

        foreach (string propertyAlias in rule.OutgoingPickerProperties)
        {
            string? raw = content.GetValue<string>(propertyAlias);
            if (string.IsNullOrWhiteSpace(raw)) continue;

            foreach (Guid referencedKey in ParseUdiGuids(raw))
            {
                IContent? referenced = _contentService.GetById(referencedKey);
                if (referenced == null) continue;
                foreach (string u in _urlResolver.GetUrlsForAllCultures(referenced))
                    urls.Add(u);
            }
        }

        if (!string.IsNullOrEmpty(rule.IncludeAncestorSubtree))
        {
            bool subtreeTriggered = rule.IncludeAncestorSubtreeOnDirtyProperties.Length == 0
                || reason is CachePurgeReason.Unpublish or CachePurgeReason.Trash or CachePurgeReason.Return;
            if (!subtreeTriggered)
            {
                foreach (string alias in rule.IncludeAncestorSubtreeOnDirtyProperties)
                {
                    if (IsDirtyAlias(content, alias)) { subtreeTriggered = true; break; }
                }
            }

            // Content in the recycle bin has no such ancestor any more. RemovedUrls looks it up before the move.
            if (subtreeTriggered && !content.Trashed)
            {
                IContent? ancestor = FindAncestorOfType(content, rule.IncludeAncestorSubtree);
                if (ancestor is null)
                {
                    _logger.LogWarning(
                        "IncludeAncestorSubtree configured but no ancestor of type '{Type}' found for content {ContentId} ({Alias})",
                        rule.IncludeAncestorSubtree, content.Id, content.ContentType.Alias);
                }
                else if (!subtreesRead.Contains(ancestor.Id))
                {
                    foreach (string u in _urlResolver.GetUrlsForAllCultures(ancestor))
                        urls.Add(u);

                    const int MaxDescendantsPerPublish = 5000;
                    IEnumerable<IContent> descendants = _contentService.GetPagedDescendants(
                        ancestor.Id, 0, MaxDescendantsPerPublish, out long total);
                    foreach (IContent d in descendants)
                    {
                        if (d.Id == content.Id) continue;
                        foreach (string u in _urlResolver.GetUrlsForAllCultures(d))
                            urls.Add(u);
                    }
                    _logger.LogInformation(
                        "Subtree enumeration: ancestor {AncestorId} ({AncestorType}) → {Count} descendants",
                        ancestor.Id, ancestor.ContentType.Alias, total);
                    subtreesRead.Add(ancestor.Id);
                }
            }
        }

        return true;
    }

    private IContent? FindAncestorOfType(IContent content, string ancestorType)
    {
        IContent? current = content;
        int safety = 16;
        while (current is not null && safety-- > 0)
        {
            if (current.ContentType.Alias.Equals(ancestorType, StringComparison.OrdinalIgnoreCase))
                return current;
            if (current.ParentId <= 0) return null;
            current = _contentService.GetById(current.ParentId);
        }
        return null;
    }

    // "Name" is special-cased: WasPropertyDirty misses culture-variant renames, so
    // CachePurgeOnSavedHandler detects them and stashes the result in IContentChangeTracker.
    private bool IsDirtyAlias(IContent content, string alias)
    {
        if (!alias.Equals("Name", StringComparison.OrdinalIgnoreCase))
        {
            return content.WasPropertyDirty(alias);
        }

        if (content.WasPropertyDirty("Name")) return true;

        if (content.ContentType.VariesByCulture() && content.CultureInfos is not null)
        {
            foreach (var cultureInfo in content.CultureInfos)
            {
                if (cultureInfo.WasPropertyDirty("Name")) return true;
            }
        }

        return _changeTracker.ConsumeNameChanged(content.Id);
    }

    private IEnumerable<Guid> ParseUdiGuids(string rawContent)
    {
        foreach (string udiString in rawContent.Split(',', StringSplitOptions.RemoveEmptyEntries))
        {
            string trimmed = udiString.Trim();
            Guid? guid = null;
            try
            {
                guid = new GuidUdi(new Uri(trimmed)).Guid;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not parse UDI '{Udi}'", trimmed);
            }
            if (guid.HasValue) yield return guid.Value;
        }
    }
}

namespace Infoportal.Cms.AlphabeticalSorting.Services;

/// <summary>
/// Which nodes keep their children in alphabetical order. The rules match document types and places in the tree, so
/// nodes editors add later are sorted too.
/// </summary>
public static class SortingRules
{
    /// <summary>
    /// Document types whose children are sorted wherever they are: a page's "Sideblokker" folder, the form catalogue
    /// with its providers, forms and counties, the categories of forms, and "Støtteordninger".
    /// </summary>
    public static readonly string[] SortedTypes =
    [
        "sysContentAssetFolder",
        "schemaOverviewPage",
        "providerPage",
        "schemaPage",
        "schemaCountyPage",
        "categoryPage",
        "subsidyOverviewPage",
    ];

    /// <summary>
    /// "Delte blokker". Its folders, and the folders below it, are sorted. The blocks there are not, because the order
    /// of their children, such as the items of an accordion, is the order editors gave them.
    /// </summary>
    public static readonly Guid SharedBlocksKey = Guid.Parse("e56f85d0-e833-4e02-976a-2d11fe4d598c");

    /// <summary>
    /// Folder types sorted under "Delte blokker" only. Folders of type sysContentAssetFolder are sorted everywhere,
    /// through <see cref="SortedTypes"/>, so they are not listed here.
    /// </summary>
    public static readonly string[] SharedBlocksFolderTypes = ["sysContentFolder"];

    /// <summary>
    /// Nodes that keep the order editors gave their children, although a rule above matches them: the category
    /// "Starte, endre, avvikle".
    /// </summary>
    public static readonly Guid[] Exceptions = [Guid.Parse("a86adc4b-a2fc-48dc-9fce-723836247248")];
}

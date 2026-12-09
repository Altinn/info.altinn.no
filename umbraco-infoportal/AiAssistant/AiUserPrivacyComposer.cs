using Umbraco.AI.Core.RuntimeContext;
using Umbraco.AI.Extensions;
using Umbraco.AI.Startup.Configuration;
using Umbraco.Cms.Core.Composing;

namespace Infoportal.Cms.AiAssistant;

/// <summary>
/// Keeps the editor's name, username, key and user groups out of what Umbraco AI sends to the model. Umbraco AI adds them
/// to the system message of every prompt and Copilot request; only the editor's language is kept.
/// </summary>
[ComposeAfter(typeof(UmbracoAIComposer))]
public class AiUserPrivacyComposer : IComposer
{
    // Umbraco AI's contributor is internal, so it is found by name. If a release renames it, this throws and the site
    // doesn't start, rather than the editor's name quietly reaching the model again.
    public static readonly Type UmbracoUserContextContributor = Type.GetType(
        "Umbraco.AI.Core.RuntimeContext.Contributors.UserContextContributor, Umbraco.AI.Core",
        throwOnError: true)!;

    public void Compose(IUmbracoBuilder builder) => KeepOnlyUserLanguage(builder.AIRuntimeContextContributors());

    public static void KeepOnlyUserLanguage(AIRuntimeContextContributorCollectionBuilder contributors) =>
        contributors.Replace(UmbracoUserContextContributor, typeof(UserLanguageContributor));
}

using Infoportal.Cms.AiAssistant;
using Umbraco.AI.Core.RuntimeContext;

namespace Infoportal.Cms.Tests.AiAssistant;

public class AiUserPrivacyComposerTests
{
    [Fact]
    public void Umbraco_AI_still_has_the_contributor_that_sends_the_user()
    {
        Assert.True(typeof(IAIRuntimeContextContributor).IsAssignableFrom(AiUserPrivacyComposer.UmbracoUserContextContributor));
    }

    [Fact]
    public void The_user_contributor_is_replaced_in_its_place()
    {
        var contributors = new AIRuntimeContextContributorCollectionBuilder();
        contributors.Append(typeof(FirstContributor));
        contributors.Append(AiUserPrivacyComposer.UmbracoUserContextContributor);
        contributors.Append(typeof(LastContributor));

        AiUserPrivacyComposer.KeepOnlyUserLanguage(contributors);

        Assert.Equal(
            [typeof(FirstContributor), typeof(UserLanguageContributor), typeof(LastContributor)],
            contributors.GetTypes());
    }

    [Fact]
    public void Only_the_language_is_told()
    {
        Assert.Equal("## Current User\n- Language: nb-NO", UserLanguageContributor.Format("nb-NO"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" ")]
    public void Nothing_is_told_without_a_language(string? language)
    {
        Assert.Null(UserLanguageContributor.Format(language));
    }

    private sealed class FirstContributor : IAIRuntimeContextContributor
    {
        public void Contribute(AIRuntimeContext context)
        {
        }
    }

    private sealed class LastContributor : IAIRuntimeContextContributor
    {
        public void Contribute(AIRuntimeContext context)
        {
        }
    }
}

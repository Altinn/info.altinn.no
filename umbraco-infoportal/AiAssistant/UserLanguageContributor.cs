using Umbraco.AI.Core.RuntimeContext;
using Umbraco.Cms.Core.Security;

namespace Infoportal.Cms.AiAssistant;

/// <summary>
/// Tells the model the editor's backoffice language, so it answers in it, and nothing else about the editor.
/// </summary>
public class UserLanguageContributor(IBackOfficeSecurityAccessor securityAccessor) : IAIRuntimeContextContributor
{
    public void Contribute(AIRuntimeContext context)
    {
        string? message = Format(securityAccessor.BackOfficeSecurity?.CurrentUser?.Language);
        if (message is not null)
        {
            context.SystemMessageParts.Add(message);
        }
    }

    public static string? Format(string? language) =>
        string.IsNullOrWhiteSpace(language) ? null : $"## Current User\n- Language: {language}";
}

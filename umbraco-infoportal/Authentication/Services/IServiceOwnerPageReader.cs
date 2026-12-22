using Infoportal.Cms.Authentication.Models;

namespace Infoportal.Cms.Authentication.Services;

public interface IServiceOwnerPageReader
{
    /// <summary>The published service owner pages. Drafts and pages in the recycle bin are left out.</summary>
    Task<IReadOnlyList<ServiceOwnerPage>> ReadPublishedAsync();
}

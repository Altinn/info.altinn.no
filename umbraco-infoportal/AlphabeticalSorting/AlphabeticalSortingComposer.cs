using Infoportal.Cms.AlphabeticalSorting.Jobs;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Infrastructure.BackgroundJobs;

namespace Infoportal.Cms.AlphabeticalSorting;

public class AlphabeticalSortingComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.Configure<AlphabeticalSortingOptions>(
            builder.Config.GetSection(AlphabeticalSortingOptions.SectionName));
        builder.Services.AddSingleton<SortedParentFinder>();
        builder.Services.AddSingleton<ChildSorter>();
        builder.Services.AddSingleton<IAlphabeticalSorter, AlphabeticalSorter>();
        builder.Services.AddSingleton<SortingRunner>();
        builder.Services.AddSingleton<IDistributedBackgroundJob, AlphabeticalSortingJob>();
    }
}

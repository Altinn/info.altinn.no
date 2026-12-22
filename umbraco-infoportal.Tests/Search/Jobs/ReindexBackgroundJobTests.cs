using System.Reflection;
using Infoportal.Cms.Search;
using Infoportal.Cms.Search.Jobs;
using Infoportal.Cms.Search.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PropertyEditors;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;
using Umbraco.Cms.Core.Web;
using Umbraco.Extensions;

namespace Infoportal.Cms.Tests.Search.Jobs;

public class ReindexBackgroundJobTests
{
    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(new DefaultShortStringHelperConfig());

    [Fact]
    public async Task Each_language_of_a_page_is_read_in_an_Umbraco_context_with_that_language()
    {
        IContent page = PublishedPage("nb", "en");
        IUmbracoContext? umbracoContext = null;
        VariationContext? variationContext = null;
        var readIn = new List<(bool HasUmbracoContext, string? Culture)>();

        IUmbracoContextAccessor umbracoContextAccessor = InterfaceStub<IUmbracoContextAccessor>.With(new()
        {
            ["Clear"] = _ => umbracoContext = null,
        });
        IVariationContextAccessor variationContextAccessor = InterfaceStub<IVariationContextAccessor>.With(new()
        {
            ["set_VariationContext"] = args => variationContext = (VariationContext?)args[0],
        });
        IUmbracoContextFactory umbracoContextFactory = InterfaceStub<IUmbracoContextFactory>.With(new()
        {
            ["EnsureUmbracoContext"] = _ =>
            {
                umbracoContext = InterfaceStub<IUmbracoContext>.With(new() { ["Dispose"] = _ => null });
                return new UmbracoContextReference(umbracoContext, isRoot: true, umbracoContextAccessor);
            },
        });
        // The extractor looks up the content type first, so this shows what it reads the page in.
        IContentTypeService contentTypeService = InterfaceStub<IContentTypeService>.With(new()
        {
            ["Get"] = _ =>
            {
                readIn.Add((umbracoContext != null, variationContext?.Culture));
                return null;
            },
        });

        ServiceProvider services = new ServiceCollection()
            .AddSingleton(umbracoContextFactory)
            .AddSingleton(variationContextAccessor)
            .AddSingleton(InterfaceStub<IContentService>.With(new()
            {
                ["GetRootContent"] = _ => new[] { page },
                ["GetPagedChildren"] = args =>
                {
                    args[3] = 0L; // The out parameter totalRecords
                    return Array.Empty<IContent>();
                },
                ["GetById"] = _ => page,
            }))
            .AddSingleton(InterfaceStub<ISearchService>.With(new()
            {
                ["CreateReindexTargetAsync"] = args => Task.FromResult($"index-{args[0]}"),
                ["SwapToReindexTargetAsync"] = _ => Task.CompletedTask,
                ["AbortReindexTargetAsync"] = _ => Task.CompletedTask,
            }))
            .AddSingleton(new ContentTextExtractor(
                contentTypeService,
                InterfaceStub<IDataTypeService>.With([]),
                InterfaceStub<IPublishedElementCache>.With([]),
                umbracoContextFactory,
                Options.Create(new ElasticsearchOptions()),
                NullLogger<ContentTextExtractor>.Instance))
            .BuildServiceProvider();
        var job = new ReindexBackgroundJob(
            services.GetRequiredService<IServiceScopeFactory>(),
            NullLogger<ReindexBackgroundJob>.Instance);

        await job.ExecuteReindexAsync(CancellationToken.None);

        Assert.Equal("completed", ReindexBackgroundJob.Status);
        Assert.Equal([(true, "nb"), (true, "en")], readIn);
        Assert.Null(umbracoContext);
    }

    private static Content PublishedPage(params string[] cultures)
    {
        var contentType = new ContentType(ShortStringHelper, -1)
        {
            Alias = "helpPage",
            Name = "Help page",
            Variations = ContentVariation.Culture,
        };
        var page = new Content("Page", -1, contentType, cultures[0]);
        var noEditors = new PropertyEditorCollection(new DataEditorCollection(() => []));

        foreach (string culture in cultures)
        {
            page.SetCultureName("Page", culture);
            CultureImpact impact = CultureImpact.Explicit(culture, isDefault: culture == cultures[0]);
            Assert.True(page.PublishCulture(impact, DateTime.UtcNow, noEditors));
        }

        page.PublishedState = PublishedState.Publishing;
        page.Published = true;
        return page;
    }

    /// <summary>
    /// Implements the methods of an interface that a test needs, without writing out all the others.
    /// </summary>
    public class InterfaceStub<T> : DispatchProxy where T : class
    {
        private Dictionary<string, Func<object?[], object?>> _methods = [];

        public static T With(Dictionary<string, Func<object?[], object?>> methods)
        {
            T proxy = Create<T, InterfaceStub<T>>();
            ((InterfaceStub<T>)(object)proxy)._methods = methods;
            return proxy;
        }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
            _methods.TryGetValue(targetMethod!.Name, out var method)
                ? method(args ?? [])
                : throw new NotSupportedException($"{typeof(T).Name}.{targetMethod.Name} is not stubbed");
    }
}

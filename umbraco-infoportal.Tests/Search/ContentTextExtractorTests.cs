using System.Reflection;
using Infoportal.Cms.Search;
using Infoportal.Cms.Search.Models;
using Infoportal.Cms.Search.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.PropertyEditors;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;
using Umbraco.Cms.Core.Web;
using Umbraco.Extensions;

namespace Infoportal.Cms.Tests.Search;

public class ContentTextExtractorTests
{
    private const string TextBox = "Umbraco.TextBox";
    private const string BlockList = "Umbraco.BlockList";

    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(new DefaultShortStringHelperConfig());

    [Fact]
    public void Draft_changes_are_not_indexed()
    {
        ContentType contentType = CreatePageType();
        Content page = CreatePage(contentType, "published");
        Publish(page, "nb");
        Write(page, "nb", "draft");

        SearchDocument document = Assert.Single(CreateExtractor(contentType).ExtractDocuments(page, "nb"));

        Assert.Equal("Title nb published", document.Title);
        Assert.Equal("Title nb published", Assert.Single(document.TitleSuggest));
        Assert.Equal("Intro nb published", document.Ingress);
        Assert.Equal("Intro nb published Shared published", document.Body);
        Assert.Equal("Meta nb published", document.MetaDescription);
    }

    [Fact]
    public void Publishing_one_language_does_not_index_the_draft_of_another()
    {
        ContentType contentType = CreatePageType();
        Content page = CreatePage(contentType, "published");
        Publish(page, "nb");
        Publish(page, "nn");
        Write(page, "nb", "changed");
        Write(page, "nn", "changed");
        Publish(page, "nb");

        ContentTextExtractor extractor = CreateExtractor(contentType);

        Assert.Equal("Title nb changed", Assert.Single(extractor.ExtractDocuments(page, "nb")).Title);
        SearchDocument nynorsk = Assert.Single(extractor.ExtractDocuments(page, "nn"));
        Assert.Equal("Title nn published", nynorsk.Title);
        Assert.Equal("Intro nn published", nynorsk.Ingress);
    }

    [Fact]
    public void Blocks_published_in_the_format_from_before_Umbraco_15_are_indexed()
    {
        ContentType contentType = CreatePageType();
        Content page = CreatePage(contentType, "published");
        page.SetValue("mainIntro", """
            {
              "contentData": [
                {
                  "contentTypeKey": "5e91d751-a21f-4b73-9490-cdd177c8495f",
                  "udi": "umb://element/22914adbd0b14a5094d37e4cbae8dbf3",
                  "key": "22914adb-d0b1-4a50-94d3-7e4cbae8dbf3",
                  "heading": "Deadline",
                  "content": "<p>Within 7 days</p>",
                  "blockPicker": "umb://document/a59743c3598e4c9797d0aad2426d7f21"
                }
              ]
            }
            """, "nb");
        Publish(page, "nb");

        SearchDocument document = Assert.Single(CreateExtractor(contentType, BlockList).ExtractDocuments(page, "nb"));

        Assert.Equal("Deadline Within 7 days", document.Body);
    }

    private static ContentType CreatePageType()
    {
        var contentType = new ContentType(ShortStringHelper, -1)
        {
            Alias = "schemaPage",
            Name = "Schema page",
            Variations = ContentVariation.Culture,
        };
        contentType.AddPropertyType(CreateProperty("mainIntro", ContentVariation.Culture));
        contentType.AddPropertyType(CreateProperty("sharedText", ContentVariation.Nothing));
        contentType.AddPropertyType(CreateProperty("metaDescription", ContentVariation.Culture));
        return contentType;
    }

    private static PropertyType CreateProperty(string alias, ContentVariation variations) =>
        new(ShortStringHelper, TextBox, ValueStorageType.Nvarchar, alias)
        {
            Name = alias,
            Variations = variations,
        };

    private static Content CreatePage(ContentType contentType, string version)
    {
        var page = new Content("Page", -1, contentType, "nb");
        Write(page, "nb", version);
        Write(page, "nn", version);
        return page;
    }

    private static void Write(Content page, string culture, string version)
    {
        page.SetCultureName($"Title {culture} {version}", culture);
        page.SetValue("mainIntro", $"Intro {culture} {version}", culture);
        page.SetValue("metaDescription", $"Meta {culture} {version}", culture);
        page.SetValue("sharedText", $"Shared {version}");
    }

    private static void Publish(Content page, string culture) =>
        Assert.True(page.PublishCulture(
            CultureImpact.Explicit(culture, isDefault: culture == "nb"),
            DateTime.UtcNow,
            new PropertyEditorCollection(new DataEditorCollection(() => []))));

    private static ContentTextExtractor CreateExtractor(IContentType contentType, string editorAlias = TextBox)
    {
        IDataType dataType = InterfaceStub<IDataType>.Returning("get_EditorAlias", editorAlias);

        return new ContentTextExtractor(
            InterfaceStub<IContentTypeService>.Returning("Get", contentType),
            InterfaceStub<IDataTypeService>.Returning("GetAsync", Task.FromResult<IDataType?>(dataType)),
            InterfaceStub<IPublishedElementCache>.Returning("GetById", null),
            InterfaceStub<IUmbracoContextFactory>.Returning("EnsureUmbracoContext", null),
            Options.Create(new ElasticsearchOptions()),
            NullLogger<ContentTextExtractor>.Instance);
    }

    /// <summary>
    /// Implements an interface of which the extractor calls one method, without writing out all the others.
    /// </summary>
    public class InterfaceStub<T> : DispatchProxy where T : class
    {
        private string _method = "";
        private object? _result;

        public static T Returning(string method, object? result)
        {
            T proxy = Create<T, InterfaceStub<T>>();
            var stub = (InterfaceStub<T>)(object)proxy;
            stub._method = method;
            stub._result = result;
            return proxy;
        }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
            targetMethod?.Name == _method
                ? _result
                : throw new NotSupportedException($"{typeof(T).Name}.{targetMethod?.Name} is not stubbed");
    }
}

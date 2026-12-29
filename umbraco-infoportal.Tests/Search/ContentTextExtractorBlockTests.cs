using System.Reflection;
using System.Text.Json;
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

public class ContentTextExtractorBlockTests
{
    private const string BlockKey = "22914adb-d0b1-4a50-94d3-7e4cbae8dbf3";

    private static readonly IShortStringHelper ShortStringHelper =
        new DefaultShortStringHelper(new DefaultShortStringHelperConfig());

    [Fact]
    public void Rich_text_in_a_block_is_indexed_as_the_text_readers_see()
    {
        string blockList = JsonSerializer.Serialize(Blocks(
            Value("Umbraco.TextBox", "Frist"),
            Value("Umbraco.RichText", RichText("<p>Flytting av småfe&nbsp;og <strong>svin</strong></p>"))));

        SearchDocument document = Extract("Umbraco.BlockList", blockList);

        Assert.Equal("Frist Flytting av småfe og svin", document.Body);
    }

    [Fact]
    public void Reference_to_a_picked_block_is_not_indexed()
    {
        string richText = RichText(
            $"""<p>Intro</p><umb-rte-block data-content-key="{BlockKey}"></umb-rte-block>""",
            Blocks(Value("Umbraco.MultiNodeTreePicker", "umb://document/404ed40b51d9446ea175346d703e7d2e")));

        SearchDocument document = Extract("Umbraco.RichText", richText);

        Assert.Equal("Intro", document.Ingress);
        Assert.Equal("Intro", document.Body);
    }

    private static object Value(string editorAlias, string value) =>
        new { editorAlias, culture = "nb", alias = "text", value };

    private static object Blocks(params object[] values) =>
        new { contentData = new[] { new { key = BlockKey, values } } };

    // Umbraco escapes HTML and letters such as "å" in the JSON it stores, as the serializer does by default.
    private static string RichText(string markup, object? blocks = null) =>
        JsonSerializer.Serialize(new { markup, blocks });

    private static SearchDocument Extract(string editorAlias, string mainIntro)
    {
        var contentType = new ContentType(ShortStringHelper, -1)
        {
            Alias = "schemaPage",
            Name = "Schema page",
            Variations = ContentVariation.Culture,
        };
        contentType.AddPropertyType(new PropertyType(ShortStringHelper, editorAlias, ValueStorageType.Ntext, "mainIntro")
        {
            Name = "Intro",
            Variations = ContentVariation.Culture,
        });

        var page = new Content("Page", -1, contentType, "nb");
        page.SetValue("mainIntro", mainIntro, "nb");
        Assert.True(page.PublishCulture(
            CultureImpact.Explicit("nb", isDefault: true),
            DateTime.UtcNow,
            new PropertyEditorCollection(new DataEditorCollection(() => []))));

        IDataType dataType = InterfaceStub<IDataType>.Returning("get_EditorAlias", editorAlias);
        var extractor = new ContentTextExtractor(
            InterfaceStub<IContentTypeService>.Returning("Get", contentType),
            InterfaceStub<IDataTypeService>.Returning("GetAsync", Task.FromResult<IDataType?>(dataType)),
            InterfaceStub<IPublishedElementCache>.Returning("GetById", null),
            InterfaceStub<IUmbracoContextFactory>.Returning("EnsureUmbracoContext", null),
            Options.Create(new ElasticsearchOptions()),
            NullLogger<ContentTextExtractor>.Instance);

        return Assert.Single(extractor.ExtractDocuments(page, "nb"));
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

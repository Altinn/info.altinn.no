using System.Reflection;
using Infoportal.Cms.AlphabeticalSorting.Services;
using Infoportal.Cms.CachePurge.Services;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;

namespace Infoportal.Cms.Tests.CachePurge;

public class SharedBlocksTests
{
    private const string SharedBlocksPath = "-1,1158";

    [Theory]
    [InlineData("-1,1158", true)]
    [InlineData("-1,1158,1200,1300", true)]
    [InlineData("-1,11580,1300", false)]
    [InlineData("-1,1100,1300", false)]
    [InlineData("-1,-20,1300", false)]
    public void Contains_the_folder_and_what_is_below_it(string path, bool expected)
    {
        Assert.Equal(expected, Create(SharedBlocksPath).Contains(path));
    }

    [Fact]
    public void Contains_nothing_when_the_folder_does_not_exist()
    {
        Assert.False(Create(null).Contains("-1,1158,1300"));
    }

    [Theory]
    [InlineData("-1,1158,1200,1300", "-1,1158,1201,1300", true)]
    [InlineData("-1,-20,1300", "-1,1158,1300", true)]
    [InlineData("-1,1100,1300", "-1,1158,1300", false)]
    [InlineData("-1,1158,1300", "-1,1100,1300", false)]
    [InlineData("-1,-20,1300", "-1,1100,1300", false)]
    public void Contains_a_move_that_never_leaves_it(string from, string to, bool expected)
    {
        Assert.Equal(expected, Create(SharedBlocksPath).ContainsMove(from, to));
    }

    internal static SharedBlocks Create(string? sharedBlocksPath)
    {
        IContentService contentService = DispatchProxy.Create<IContentService, SharedBlocksFolder>();
        ((SharedBlocksFolder)(object)contentService).Folder =
            sharedBlocksPath is null ? null : CreateContent("sysContentFolder", sharedBlocksPath);
        return new SharedBlocks(contentService);
    }

    internal static Content CreateContent(string alias, string path)
    {
        var type = new ContentType(new DefaultShortStringHelper(new DefaultShortStringHelperConfig()), -1) { Alias = alias };
        return new Content("Test", -1, type) { Path = path };
    }

    // Answers only the lookup of "Delte blokker".
    public class SharedBlocksFolder : DispatchProxy
    {
        public IContent? Folder { get; set; }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
            targetMethod?.Name == "GetById" && args is [Guid key] && key == SortingRules.SharedBlocksKey
                ? Folder
                : throw new NotSupportedException(targetMethod?.Name);
    }
}

using Infoportal.Cms.EditorGuides.Services;

namespace Infoportal.Cms.Tests.EditorGuides;

public class EditorGuideReaderTests
{
    [Fact]
    public void The_markup_is_read_from_a_stored_rich_text_value()
        => Assert.Equal(
            "<p>Slik gjør du</p>",
            EditorGuideReader.ExtractMarkup("""{"markup":"<p>Slik gjør du</p>","blocks":null}"""));

    [Fact]
    public void Plain_markup_is_kept_as_it_is()
        => Assert.Equal("<p>Eldre verdi</p>", EditorGuideReader.ExtractMarkup("<p>Eldre verdi</p>"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("{\"blocks\":null}")]
    public void A_missing_body_gives_empty_markup(string? source)
        => Assert.Equal(string.Empty, EditorGuideReader.ExtractMarkup(source));

    [Fact]
    public void Audiences_are_read_from_the_stored_checkbox_list()
        => Assert.Equal(
            ["Tjenestekatalogen", "Interne redaktører"],
            EditorGuideReader.ParseAudiences("""["Tjenestekatalogen","Interne redaktører"]"""));

    [Fact]
    public void No_audience_gives_no_audiences()
        => Assert.Empty(EditorGuideReader.ParseAudiences(null));

    [Theory]
    [InlineData(1)]
    [InlineData("1")]
    [InlineData(true)]
    [InlineData("True")]
    public void The_table_of_contents_is_on_when_the_toggle_is_on(object value)
        => Assert.True(EditorGuideReader.IsSwitchedOn(value));

    [Theory]
    [InlineData(null)]
    [InlineData(0)]
    [InlineData("0")]
    [InlineData("")]
    [InlineData(false)]
    public void The_table_of_contents_is_off_when_the_toggle_is_off_or_missing(object? value)
        => Assert.False(EditorGuideReader.IsSwitchedOn(value));
}

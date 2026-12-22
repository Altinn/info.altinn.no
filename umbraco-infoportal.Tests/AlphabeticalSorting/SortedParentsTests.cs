using Infoportal.Cms.AlphabeticalSorting.Services;

namespace Infoportal.Cms.Tests.AlphabeticalSorting;

public class SortedParentsTests
{
    [Fact]
    public void Reads_every_line_of_the_embedded_file()
    {
        Assert.Equal(309, SortedParents.All.Count);
    }

    [Fact]
    public void Lists_each_node_once()
    {
        Assert.Equal(SortedParents.All.Count, SortedParents.All.Distinct().Count());
    }

    [Fact]
    public void Reads_the_key_of_a_line_whose_name_has_a_comma()
    {
        Assert.Contains(Guid.Parse("2A3F10EA-41E1-4F48-BC0D-8C189F49CEBF"), SortedParents.All);
    }
}

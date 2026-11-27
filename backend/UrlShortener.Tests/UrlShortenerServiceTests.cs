using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using UrlShortener.Api.Data;
using UrlShortener.Api.Models;
using UrlShortener.Api.Services;
using Xunit;

namespace UrlShortener.Tests;

public class UrlShortenerServiceTests : IDisposable
{
    private readonly AppDbContext _db;
    private readonly UrlShortenerService _sut;
    private const string BaseUrl = "http://localhost:8080";

    public UrlShortenerServiceTests()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        _db = new AppDbContext(options);
        _sut = new UrlShortenerService(_db);
    }

    public void Dispose() => _db.Dispose();

    // --- ShortenAsync ---

    [Fact]
    public async Task ShortenAsync_WithValidUrl_ReturnsShortUrl()
    {
        var request = new ShortenUrlRequest { FullUrl = "https://example.com/very/long/path" };

        var result = await _sut.ShortenAsync(request, BaseUrl);

        result.ShortUrl.Should().StartWith(BaseUrl + "/");
        result.FullUrl.Should().Be(request.FullUrl);
        result.Alias.Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task ShortenAsync_WithCustomAlias_UsesProvidedAlias()
    {
        var request = new ShortenUrlRequest
        {
            FullUrl = "https://example.com",
            CustomAlias = "my-alias"
        };

        var result = await _sut.ShortenAsync(request, BaseUrl);

        result.Alias.Should().Be("my-alias");
        result.ShortUrl.Should().Be($"{BaseUrl}/my-alias");
    }

    [Fact]
    public async Task ShortenAsync_WithDuplicateAlias_ThrowsInvalidOperationException()
    {
        var request = new ShortenUrlRequest
        {
            FullUrl = "https://example.com",
            CustomAlias = "duplicate"
        };
        await _sut.ShortenAsync(request, BaseUrl);

        var secondRequest = new ShortenUrlRequest
        {
            FullUrl = "https://another.com",
            CustomAlias = "duplicate"
        };

        await _sut.Invoking(s => s.ShortenAsync(secondRequest, BaseUrl))
            .Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*duplicate*");
    }

    [Theory]
    [InlineData("a")]          // too short (1 char)
    [InlineData("this-alias-is-way-too-long-to-be-accepted-by-the-service-because-it-exceeds-64-characters")]
    [InlineData("bad alias")]  // contains space
    [InlineData("bad/alias")]  // contains slash
    [InlineData("café")]       // non-ASCII letter
    public async Task ShortenAsync_WithInvalidAlias_ThrowsArgumentException(string alias)
    {
        var request = new ShortenUrlRequest
        {
            FullUrl = "https://example.com",
            CustomAlias = alias
        };

        await _sut.Invoking(s => s.ShortenAsync(request, BaseUrl))
            .Should().ThrowAsync<ArgumentException>();
    }

    [Theory]
    [InlineData("health")]
    [InlineData("Health")]
    [InlineData("urls")]
    [InlineData("swagger")]
    public async Task ShortenAsync_WithReservedAlias_ThrowsAliasTakenException(string alias)
    {
        var request = new ShortenUrlRequest
        {
            FullUrl = "https://example.com",
            CustomAlias = alias
        };

        await _sut.Invoking(s => s.ShortenAsync(request, BaseUrl))
            .Should().ThrowAsync<AliasTakenException>()
            .WithMessage($"The alias '{alias}' is already taken.");
    }

    [Fact]
    public async Task ShortenAsync_GeneratesUniqueAliasEachTime()
    {
        var r1 = await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = "https://one.com" }, BaseUrl);
        var r2 = await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = "https://two.com" }, BaseUrl);

        r1.Alias.Should().NotBe(r2.Alias);
    }

    // --- GetFullUrlAsync ---

    [Fact]
    public async Task GetFullUrlAsync_WithExistingAlias_ReturnsFullUrl()
    {
        await _sut.ShortenAsync(new ShortenUrlRequest
        {
            FullUrl = "https://example.com",
            CustomAlias = "test-alias"
        }, BaseUrl);

        var result = await _sut.GetFullUrlAsync("test-alias");

        result.Should().Be("https://example.com");
    }

    [Fact]
    public async Task GetFullUrlAsync_WithUnknownAlias_ReturnsNull()
    {
        var result = await _sut.GetFullUrlAsync("nonexistent");

        result.Should().BeNull();
    }

    // --- GetPageAsync ---

    [Fact]
    public async Task GetPageAsync_ReturnsAllUrls()
    {
        await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = "https://one.com", CustomAlias = "one" }, BaseUrl);
        await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = "https://two.com", CustomAlias = "two" }, BaseUrl);

        var results = (await _sut.GetPageAsync(1, 10, BaseUrl)).Items.ToList();

        results.Should().HaveCount(2);
        results.Should().Contain(r => r.Alias == "one");
        results.Should().Contain(r => r.Alias == "two");
    }

    [Fact]
    public async Task GetPageAsync_EachItemHasCorrectShortUrl()
    {
        await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = "https://example.com", CustomAlias = "abc" }, BaseUrl);

        var results = (await _sut.GetPageAsync(1, 10, BaseUrl)).Items.ToList();

        results.Single().ShortUrl.Should().Be($"{BaseUrl}/abc");
    }

    [Fact]
    public async Task GetPageAsync_WhenEmpty_ReturnsEmptyList()
    {
        var results = (await _sut.GetPageAsync(1, 10, BaseUrl)).Items.ToList();

        results.Should().BeEmpty();
    }

    [Fact]
    public async Task GetPageAsync_WithSameCreatedAt_OrdersByIdDescending()
    {
        // Rows created in the same instant need a stable order, or paging could repeat/skip them.
        var createdAt = new DateTime(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc);
        _db.ShortenedUrls.AddRange(
            new ShortenedUrl { Id = 1, Alias = "first", FullUrl = "https://first.com", CreatedAt = createdAt },
            new ShortenedUrl { Id = 2, Alias = "second", FullUrl = "https://second.com", CreatedAt = createdAt },
            new ShortenedUrl { Id = 3, Alias = "third", FullUrl = "https://third.com", CreatedAt = createdAt });
        await _db.SaveChangesAsync();

        var result = await _sut.GetPageAsync(1, 10, BaseUrl);

        result.Items.Select(u => u.Alias).Should().Equal("third", "second", "first");
    }

    [Fact]
    public async Task GetPageAsync_Ascending_OrdersByCreatedAtThenIdAscending()
    {
        var earlier = new DateTime(2026, 1, 1, 9, 0, 0, DateTimeKind.Utc);
        var later = earlier.AddHours(1);
        _db.ShortenedUrls.AddRange(
            new ShortenedUrl { Id = 1, Alias = "later-a", FullUrl = "https://a.com", CreatedAt = later },
            new ShortenedUrl { Id = 2, Alias = "earliest", FullUrl = "https://b.com", CreatedAt = earlier },
            new ShortenedUrl { Id = 3, Alias = "later-b", FullUrl = "https://c.com", CreatedAt = later });
        await _db.SaveChangesAsync();

        var oldestFirst = await _sut.GetPageAsync(1, 10, BaseUrl, SortOrder.Ascending);
        var newestFirst = await _sut.GetPageAsync(1, 10, BaseUrl, SortOrder.Descending);

        oldestFirst.Items.Select(u => u.Alias).Should().Equal("earliest", "later-a", "later-b");
        newestFirst.Items.Select(u => u.Alias).Should().Equal("later-b", "later-a", "earliest");
    }

    [Fact]
    public async Task GetPageAsync_PageBeyondEnd_ReturnsEmptyItemsWithCorrectTotals()
    {
        // The frontend relies on these totals to step back when a page no longer exists.
        for (var i = 1; i <= 25; i++)
        {
            await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = $"https://site{i}.com", CustomAlias = $"alias{i}" }, BaseUrl);
        }

        var result = await _sut.GetPageAsync(5, 10, BaseUrl);

        result.Items.Should().BeEmpty();
        result.Page.Should().Be(5);
        result.TotalCount.Should().Be(25);
        result.TotalPages.Should().Be(3);
    }

    // --- DeleteAsync ---

    [Fact]
    public async Task DeleteAsync_WithExistingAlias_ReturnsTrueAndRemovesEntry()
    {
        await _sut.ShortenAsync(new ShortenUrlRequest { FullUrl = "https://example.com", CustomAlias = "to-delete" }, BaseUrl);

        var deleted = await _sut.DeleteAsync("to-delete");
        var afterDelete = await _sut.GetFullUrlAsync("to-delete");

        deleted.Should().BeTrue();
        afterDelete.Should().BeNull();
    }

    [Fact]
    public async Task DeleteAsync_WithUnknownAlias_ReturnsFalse()
    {
        var result = await _sut.DeleteAsync("ghost");

        result.Should().BeFalse();
    }
}

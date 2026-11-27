using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using UrlShortener.Api.Data;
using UrlShortener.Api.Models;
using Xunit;

namespace UrlShortener.Tests;

public class UrlsControllerIntegrationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;

    public UrlsControllerIntegrationTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                var descriptor = services.SingleOrDefault(
                    d => d.ServiceType == typeof(DbContextOptions<AppDbContext>));
                if (descriptor != null)
                    services.Remove(descriptor);

                var connection = new SqliteConnection("Data Source=:memory:");
                connection.Open();

                services.AddSingleton(connection);
                services.AddDbContext<AppDbContext>((sp, options) =>
                {
                    var sqliteConnection = sp.GetRequiredService<SqliteConnection>();
                    options.UseSqlite(sqliteConnection);
                });

                var serviceProvider = services.BuildServiceProvider();
                using var scope = serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.Database.EnsureCreated();
            });
        });
    }

    private HttpClient CreateClient() => _factory.CreateClient(
        new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    // --- POST /shorten ---

    [Fact]
    public async Task Post_Shorten_ValidRequest_Returns201WithShortUrl()
    {
        var client = CreateClient();

        var response = await client.PostAsJsonAsync("/shorten", new
        {
            fullUrl = "https://example.com/some/path"
        });

        if (!response.IsSuccessStatusCode)
        {
            var errorContent = await response.Content.ReadAsStringAsync();
            throw new Exception($"Request failed with status code {response.StatusCode}: {errorContent}");
        }
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        var body = await response.Content.ReadFromJsonAsync<ShortenUrlResponse>();
        body!.ShortUrl.Should().Contain("/");
        body.FullUrl.Should().Be("https://example.com/some/path");
    }

    [Fact]
    public async Task Post_Shorten_WithCustomAlias_ReturnsAliasInResponse()
    {
        var client = CreateClient();

        var response = await client.PostAsJsonAsync("/shorten", new
        {
            fullUrl = "https://example.com",
            customAlias = "my-alias"
        });

        response.StatusCode.Should().Be(HttpStatusCode.Created);
        var body = await response.Content.ReadFromJsonAsync<ShortenUrlResponse>();
        body!.Alias.Should().Be("my-alias");
    }

    [Fact]
    public async Task Post_Shorten_DuplicateAlias_Returns400()
    {
        var client = CreateClient();

        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://a.com", customAlias = "clash" });
        var response = await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://b.com", customAlias = "clash" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Post_Shorten_ReservedAlias_Returns400WithError()
    {
        var client = CreateClient();

        var response = await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://a.com", customAlias = "health" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        body!["error"].Should().Be("The alias 'health' is already taken.");
    }

    [Fact]
    public async Task Post_Shorten_MissingFullUrl_Returns400()
    {
        var client = CreateClient();

        var response = await client.PostAsJsonAsync("/shorten", new { customAlias = "abc" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Post_Shorten_InvalidUrl_Returns400()
    {
        var client = CreateClient();

        var response = await client.PostAsJsonAsync("/shorten", new { fullUrl = "not-a-url" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    // --- GET /{alias} (redirect) ---

    [Fact]
    public async Task Get_Alias_ExistingAlias_Returns302WithLocation()
    {
        var client = CreateClient();
        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://target.com", customAlias = "redir" });

        var response = await client.GetAsync("/redir");

        response.StatusCode.Should().Be(HttpStatusCode.Redirect);
        response.Headers.Location!.ToString().Should().Be("https://target.com/");
    }

    [Fact]
    public async Task Get_Alias_UnknownAlias_Returns404()
    {
        var client = CreateClient();

        var response = await client.GetAsync("/unknown-alias-xyz");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    // --- GET /urls ---

    [Fact]
    public async Task Get_Urls_ReturnsCreatedAtAsUtc()
    {
        var client = CreateClient();
        var before = DateTime.UtcNow;
        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://example.com", customAlias = "dated" });

        var json = await client.GetStringAsync("/urls");

        // Read the raw JSON: without a trailing 'Z' a browser would treat the time as local time.
        using var doc = System.Text.Json.JsonDocument.Parse(json);
        var createdAt = doc.RootElement.GetProperty("items")[0].GetProperty("createdAt").GetString();
        createdAt.Should().EndWith("Z");
        DateTime.Parse(createdAt!).ToUniversalTime().Should().BeCloseTo(before, TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task Get_Urls_ReturnsAllShortenedUrls()
    {
        var client = CreateClient();
        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://one.com", customAlias = "list-one" });
        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://two.com", customAlias = "list-two" });

        var response = await client.GetAsync("/urls");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<PagedResult<UrlListItem>>();
        body!.Items.Should().Contain(u => u.Alias == "list-one");
        body.Items.Should().Contain(u => u.Alias == "list-two");

        // No query string: the documented defaults apply
        body.Page.Should().Be(1);
        body.PageSize.Should().Be(10);
        body.TotalCount.Should().Be(2);
        body.TotalPages.Should().Be(1);
    }

    [Fact]
    public async Task Get_Urls_InvalidPageParameters_Returns400()
    {
        var client = CreateClient();

        var responseNegativePage = await client.GetAsync("/urls?page=-1&pageSize=10");
        responseNegativePage.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var responseZeroPageSize = await client.GetAsync("/urls?page=1&pageSize=0");
        responseZeroPageSize.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var responseTooLargePageSize = await client.GetAsync("/urls?page=1&pageSize=101");
        responseTooLargePageSize.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData("sideways")]
    [InlineData("1")] // would bind to an enum value if the parameter were bound as one
    public async Task Get_Urls_InvalidOrder_Returns400WithError(string order)
    {
        var client = CreateClient();

        var response = await client.GetAsync($"/urls?order={order}");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        body!["error"].Should().Contain("asc").And.Contain("desc");
    }

    [Theory]
    [InlineData("asc", new[] { "first", "second", "third" })]
    [InlineData("ASC", new[] { "first", "second", "third" })]
    [InlineData("desc", new[] { "third", "second", "first" })]
    public async Task Get_Urls_WithOrder_SortsByCreationDate(string order, string[] expected)
    {
        var client = CreateClient();
        foreach (var alias in new[] { "first", "second", "third" })
        {
            await client.PostAsJsonAsync("/shorten", new { fullUrl = $"https://{alias}.com", customAlias = alias });
        }

        var body = await client.GetFromJsonAsync<PagedResult<UrlListItem>>($"/urls?order={order}");

        body!.Items.Select(u => u.Alias).Should().Equal(expected);
    }

    [Fact]
    public async Task Get_Urls_Pagination_WorksCorrectly()
    {
        var client = CreateClient();
        for (int i = 1; i <= 25; i++)
        {
            await client.PostAsJsonAsync("/shorten", new { fullUrl = $"https://site{i}.com", customAlias = $"alias{i}" });
        }

        var responsePage1 = await client.GetAsync("/urls?page=1&pageSize=10");
        var bodyPage1 = await responsePage1.Content.ReadFromJsonAsync<PagedResult<UrlListItem>>();

        bodyPage1!.Items.Count().Should().Be(10);
        bodyPage1.Page.Should().Be(1);
        bodyPage1.PageSize.Should().Be(10);
        bodyPage1.TotalPages.Should().Be(3);
        bodyPage1.TotalCount.Should().Be(25);

        bodyPage1.Items.First().Alias.Should().Be("alias25"); // Most recent first
        bodyPage1.Items.Last().Alias.Should().Be("alias16");
        bodyPage1.Items.Should().NotContain(u => u.Alias == "alias15");

        var responsePage3 = await client.GetAsync("/urls?page=3&pageSize=10");
        var bodyPage3 = await responsePage3.Content.ReadFromJsonAsync<PagedResult<UrlListItem>>();
        bodyPage3!.Items.Count().Should().Be(5);
        bodyPage3.Page.Should().Be(3);
    }

    // --- DELETE /{alias} ---

    [Fact]
    public async Task Delete_Alias_ExistingAlias_Returns204()
    {
        var client = CreateClient();
        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://example.com", customAlias = "del-me" });

        var response = await client.DeleteAsync("/del-me");

        response.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Delete_Alias_ThenGet_Returns404()
    {
        var client = CreateClient();
        await client.PostAsJsonAsync("/shorten", new { fullUrl = "https://example.com", customAlias = "gone" });

        await client.DeleteAsync("/gone");
        var getResponse = await client.GetAsync("/gone");

        getResponse.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Delete_Alias_UnknownAlias_Returns404()
    {
        var client = CreateClient();

        var response = await client.DeleteAsync("/nobody");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    // --- GET /health ---

    [Fact]
    public async Task Get_Health_Returns200Healthy()
    {
        var client = CreateClient();

        var response = await client.GetAsync("/health");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).Should().Be("Healthy");
    }

    [Fact]
    public async Task Get_Health_WhenDatabaseBroken_Returns503()
    {
        var client = CreateClient();
        var connection = _factory.Services.GetRequiredService<SqliteConnection>();
        using (var command = connection.CreateCommand())
        {
            command.CommandText = "DROP TABLE ShortenedUrls";
            command.ExecuteNonQuery();
        }

        var response = await client.GetAsync("/health");

        response.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        (await response.Content.ReadAsStringAsync()).Should().Be("Unhealthy");
    }
}

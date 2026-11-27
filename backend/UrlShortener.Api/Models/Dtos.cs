using System.ComponentModel.DataAnnotations;

namespace UrlShortener.Api.Models;

public class ShortenUrlRequest
{
    [Required(ErrorMessage = "fullUrl is required.")]
    [Url(ErrorMessage = "fullUrl must be a valid URL.")]
    public required string FullUrl { get; set; }

    public string? CustomAlias { get; set; }
}

public class ShortenUrlResponse
{
    public required string ShortUrl { get; set; }
    public required string Alias { get; set; }
    public required string FullUrl { get; set; }
}

public class UrlListItem
{
    public required string Alias { get; set; }
    public required string FullUrl { get; set; }
    public required string ShortUrl { get; set; }
    public required DateTime CreatedAt { get; set; }
}

/// <summary>
/// Order of the URL list by creation date. Matches the query string values "desc" (default)
/// and "asc".
/// </summary>
public enum SortOrder
{
    /// <summary>Newest first.</summary>
    Descending,

    /// <summary>Oldest first.</summary>
    Ascending
}

public class ErrorResponse
{
    public required string Error { get; set; }
}

public class PagedResult<T>
{
    public required IReadOnlyList<T> Items { get; set; }
    public required int Page { get; set; }
    public required int PageSize { get; set; }
    public required int TotalPages { get; set; }
    public required int TotalCount { get; set; }
}

using UrlShortener.Api.Models;

namespace UrlShortener.Api.Services;

public interface IUrlShortenerService
{
    Task<ShortenUrlResponse> ShortenAsync(ShortenUrlRequest request, string baseUrl);
    Task<string?> GetFullUrlAsync(string alias);
    Task<bool> DeleteAsync(string alias);
    Task<PagedResult<UrlListItem>> GetPageAsync(
        int page, int pageSize, string baseUrl, SortOrder order = SortOrder.Descending);
}

using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using UrlShortener.Api.Data;
using UrlShortener.Api.Models;

namespace UrlShortener.Api.Services;

public class UrlShortenerService : IUrlShortenerService
{
    private readonly AppDbContext _db;

    public UrlShortenerService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<ShortenUrlResponse> ShortenAsync(ShortenUrlRequest request, string baseUrl)
    {
        var alias = string.IsNullOrWhiteSpace(request.CustomAlias)
            ? await GenerateUniqueAlias()
            : request.CustomAlias.Trim();

        if (!IsValidAlias(alias))
            throw new InvalidAliasException("Alias may only contain letters, numbers, and hyphens (2–64 characters).");

        if (ReservedAliases.Contains(alias))
            throw new AliasTakenException(alias);

        var exists = await _db.ShortenedUrls.AnyAsync(u => u.Alias == alias);
        if (exists)
            throw new AliasTakenException(alias);

        var entry = new ShortenedUrl
        {
            Alias = alias,
            FullUrl = request.FullUrl
        };

        _db.ShortenedUrls.Add(entry);
        await _db.SaveChangesAsync();

        return new ShortenUrlResponse
        {
            Alias = alias,
            FullUrl = request.FullUrl,
            ShortUrl = $"{baseUrl}/{alias}"
        };
    }

    public async Task<string?> GetFullUrlAsync(string alias)
    {
        var entry = await _db.ShortenedUrls
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Alias == alias);

        return entry?.FullUrl;
    }

    public async Task<bool> DeleteAsync(string alias)
    {
        ShortenedUrl? entry = await _db.ShortenedUrls.FirstOrDefaultAsync(u => u.Alias == alias);
        if (entry is null)
            return false;
        
        _db.ShortenedUrls.Remove(entry);
        await _db.SaveChangesAsync();
        
        return true;
    }

    public async Task<PagedResult<UrlListItem>> GetPageAsync(
        int page, int pageSize, string baseUrl, SortOrder order = SortOrder.Descending)
    {
        var query = _db.ShortenedUrls.AsNoTracking();

        // Id breaks ties between rows created in the same instant, so page boundaries are stable.
        var sorted = order == SortOrder.Ascending
            ? query.OrderBy(u => u.CreatedAt).ThenBy(u => u.Id)
            : query.OrderByDescending(u => u.CreatedAt).ThenByDescending(u => u.Id);

        var items = await sorted
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(u => new UrlListItem
            {
                Alias = u.Alias,
                FullUrl = u.FullUrl,
                ShortUrl = $"{baseUrl}/{u.Alias}",
                CreatedAt = u.CreatedAt
            })
            .ToListAsync();

        var totalItems = await _db.ShortenedUrls.CountAsync();
        return new PagedResult<UrlListItem>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalItems,
            TotalPages = (int)Math.Ceiling(totalItems / (double)pageSize)
        };
    }

    // --- Private helpers ---
    
    private const string AliasAlphabet =
        "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private const int GeneratedAliasLength = 7;
    private const int MaxGenerationAttempts = 5;

    private static readonly HashSet<string> ReservedAliases =
        new(StringComparer.OrdinalIgnoreCase) { "health", "urls" };

    private async Task<string> GenerateUniqueAlias()
    {
        for (var i = 0; i < MaxGenerationAttempts; i++)
        {
            var alias = GenerateAlias();
            if (!await AliasExists(alias))
            {
                return alias;
            }
        }
        
        throw new InvalidOperationException("Could not generate a unique alias.");
    }

    private Task<bool> AliasExists(string alias)
    {
        return _db.ShortenedUrls.AnyAsync(u => u.Alias == alias);
    }

    private static string GenerateAlias()
    {
        return RandomNumberGenerator.GetString(AliasAlphabet, GeneratedAliasLength);
    }

    private static bool IsValidAlias(string alias)
    {
        if (alias.Length < 2 || alias.Length > 64)
            return false;

        return alias.All(c => char.IsAsciiLetterOrDigit(c) || c == '-');
    }
}

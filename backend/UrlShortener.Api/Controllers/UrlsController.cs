using Microsoft.AspNetCore.Mvc;
using UrlShortener.Api.Models;
using UrlShortener.Api.Services;

namespace UrlShortener.Api.Controllers;

[ApiController]
public class UrlsController : ControllerBase
{
    private readonly IUrlShortenerService _service;
    private readonly ILogger<UrlsController> _logger;

    public UrlsController(IUrlShortenerService service, ILogger<UrlsController> logger)
    {
        _service = service;
        _logger = logger;
    }

    /// <summary>Shortens a URL, using the custom alias if one is given or generating one if not.</summary>
    /// <response code="201">The URL was shortened.</response>
    /// <response code="400">The URL or alias is invalid, or the alias is already taken.</response>
    [HttpPost("shorten")]
    [ProducesResponseType(typeof(ShortenUrlResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ErrorResponse), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Shorten([FromBody] ShortenUrlRequest request)
    {
        try
        {
            var baseUrl = GetBaseUrl();
            var result = await _service.ShortenAsync(request, baseUrl);
            _logger.LogInformation("Created short URL {Alias}", result.Alias);

            return Created($"/{result.Alias}", result);
        }
        catch (InvalidAliasException e)
        {
            return BadRequest(new ErrorResponse { Error = e.Message });
        }
        catch (AliasTakenException e)
        {
            return BadRequest(new ErrorResponse { Error = e.Message });
        }
    }

    /// <summary>Lists shortened URLs one page at a time, sorted by creation date.</summary>
    /// <param name="page">Page number, starting at 1.</param>
    /// <param name="pageSize">Number of URLs per page, from 1 to 100.</param>
    /// <param name="order">`desc` for newest first (the default) or `asc` for oldest first.</param>
    /// <response code="200">The requested page. A page past the end has no items.</response>
    /// <response code="400">`page`, `pageSize` or `order` is invalid.</response>
    [HttpGet("urls")]
    [ProducesResponseType(typeof(PagedResult<UrlListItem>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ErrorResponse), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GetUrls(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string order = "desc")
    {
        if (page <= 0) return BadRequest(new ErrorResponse { Error = "Page number must be greater than 0." });
        if (pageSize <= 0 || pageSize > 100) return BadRequest(new ErrorResponse { Error = "Page size must be between 1 and 100." });

        // Parsed by hand rather than binding to the enum: enum binding also accepts numbers and
        // returns a different error format from the rest of this API.
        SortOrder? sortOrder = order.ToLowerInvariant() switch
        {
            "desc" => SortOrder.Descending,
            "asc" => SortOrder.Ascending,
            _ => null
        };
        if (sortOrder is null) return BadRequest(new ErrorResponse { Error = "Order must be 'asc' or 'desc'." });

        var baseUrl = GetBaseUrl();
        var pagedResult = await _service.GetPageAsync(page, pageSize, baseUrl, sortOrder.Value);
        return Ok(pagedResult);
    }

    /// <summary>Redirects to the full URL for an alias.</summary>
    /// <response code="302">Redirects to the full URL.</response>
    /// <response code="404">No URL has this alias.</response>
    [HttpGet("{alias}")]
    [ProducesResponseType(StatusCodes.Status302Found)]
    [ProducesResponseType(typeof(ErrorResponse), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RedirectToUrl(string alias)
    {
        var fullUrl = await _service.GetFullUrlAsync(alias);
        if (fullUrl is null)
            return NotFound(new ErrorResponse { Error = $"No URL found for alias '{alias}'." });

        return Redirect(fullUrl);
    }

    /// <summary>Deletes a shortened URL.</summary>
    /// <response code="204">The URL was deleted.</response>
    /// <response code="404">No URL has this alias.</response>
    [HttpDelete("{alias}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ErrorResponse), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(string alias)
    {
        var deleted = await _service.DeleteAsync(alias);
        if (!deleted)
            return NotFound(new ErrorResponse { Error = $"No URL found for alias '{alias}'." });

        _logger.LogInformation("Deleted short URL {Alias}", alias);
        return NoContent();
    }

    private string GetBaseUrl()
    {
        return $"{Request.Scheme}://{Request.Host}";
    }
}

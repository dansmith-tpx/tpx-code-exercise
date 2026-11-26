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

    // POST /shorten
    [HttpPost("shorten")]
    public async Task<IActionResult> Shorten([FromBody] ShortenUrlRequest request)
    {        
        try
        {
            var baseUrl = GetBaseUrl();
            var result = await _service.ShortenAsync(request, baseUrl);

            return Created($"/{result.Alias}", result);
        }
        catch (InvalidAliasException e)
        {
            return BadRequest(new  { error = e.Message });
        }
        catch (AliasTakenException e)
        {
            return BadRequest(new  { error = e.Message });
        }
    }

    // GET /urls
    [HttpGet("urls")]
    [ProducesResponseType(typeof(PagedResult<UrlListItem>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetUrls([FromQuery] int page = 1, [FromQuery] int pageSize = 10)
    {
        if (page <= 0) return BadRequest(new { error = "Page number must be greater than 0." });
        if (pageSize <= 0 || pageSize > 100) return BadRequest(new { error = "Page size must be between 1 and 100." });
        
        var baseUrl = GetBaseUrl();
        var pagedResult = await _service.GetPageAsync(page, pageSize, baseUrl);
        return Ok(pagedResult);
    }

    // GET /{alias}  — redirect
    [HttpGet("{alias}")]
    [ProducesResponseType(StatusCodes.Status302Found)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RedirectToUrl(string alias)
    {
        var fullUrl = await _service.GetFullUrlAsync(alias);
        if (fullUrl is null)
            return NotFound(new { error = $"No URL found for alias '{alias}'." });

        return Redirect(fullUrl);
    }

    // DELETE /{alias}
    [HttpDelete("{alias}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(string alias)
    {
        var deleted = await _service.DeleteAsync(alias);
        if (!deleted)
            return NotFound(new { error = $"No URL found for alias '{alias}'." });

        return NoContent();
    }

    private string GetBaseUrl()
    {
        return $"{Request.Scheme}://{Request.Host}";
    }
}

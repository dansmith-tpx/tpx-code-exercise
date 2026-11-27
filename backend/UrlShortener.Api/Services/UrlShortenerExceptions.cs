namespace UrlShortener.Api.Services;

public class InvalidAliasException(string message) : ArgumentException(message);

public class AliasTakenException(string alias)
    : InvalidOperationException($"The alias '{alias}' is already taken.");

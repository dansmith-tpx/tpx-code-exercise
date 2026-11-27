using Microsoft.EntityFrameworkCore;
using UrlShortener.Api.Data;
using UrlShortener.Api.Middleware;
using UrlShortener.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// --- Services ---
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new() { Title = "URL Shortener API", Version = "v1" });
    c.SupportNonNullableReferenceTypes();
    c.IncludeXmlComments(Path.Combine(AppContext.BaseDirectory, "UrlShortener.Api.xml"));
});

// SQLite persistence; database file lives in /data for Docker volume mounting
var dbPath = builder.Configuration["DatabasePath"] ?? "urlshortener.db";
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite($"Data Source={dbPath}"));

builder.Services.AddScoped<IUrlShortenerService, UrlShortenerService>();

builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>(customTestQuery: async (db, ct) =>
    {
        await db.ShortenedUrls.AnyAsync(ct);
        // Return true due to potential of no rows existing yet but db connection being valid.
        return true;
    });

// CORS – allow the React dev server and any configured frontend origin
var allowedOrigins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:3000", "http://localhost:5173", "*"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
        policy.WithOrigins(allowedOrigins)
              .AllowAnyMethod()
              .AllowAnyHeader());
});

var app = builder.Build();

// --- Ensure DB is created / migrated on startup ---
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();
}

// --- Middleware pipeline ---
app.UseMiddleware<GlobalExceptionMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("FrontendPolicy");
app.MapControllers();
app.MapHealthChecks("/health");

app.Run();

// Needed for WebApplicationFactory in integration tests
public partial class Program { }

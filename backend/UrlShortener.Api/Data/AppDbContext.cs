using Microsoft.EntityFrameworkCore;
using UrlShortener.Api.Models;

namespace UrlShortener.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<ShortenedUrl> ShortenedUrls => Set<ShortenedUrl>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ShortenedUrl>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Alias).IsUnique();
            entity.Property(e => e.Alias).IsRequired().HasMaxLength(128);
            entity.Property(e => e.FullUrl).IsRequired().HasMaxLength(2048);

            // SQLite has no time zone type, so values come back as DateTimeKind.Unspecified and
            // serialise without a 'Z'. They are always written as UTC, so mark them as UTC on read.
            entity.Property(e => e.CreatedAt)
                .HasConversion(v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
        });
    }
}

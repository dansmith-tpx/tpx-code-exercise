import { useUrlShortener } from './hooks/useUrlShortener';
import { ShortenForm } from './components/ShortenForm';
import { ResultBanner } from './components/ResultBanner';
import { UrlTable } from './components/UrlTable';
import { Pagination } from './components/Pagination';

export default function App() {
  const {
    urls,
    listStatus,
    error,
    lastCreated,
    shorten,
    deleteUrl,
    reload,
    clearLastCreated,
    deleting,
    page,
    totalPages,
    totalCount,
    pageSize,
    order,
    setPage,
    setPageSize,
    setOrder,
  } = useUrlShortener();

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header__inner">
          <div className="logo">
            <span className="logo__mark" aria-hidden="true">
              ⌁
            </span>
            <span className="logo__name">Snip</span>
          </div>
          <p className="tagline">Long URLs, made short.</p>
        </div>
      </header>

      <main className="app-main">
        <section className="card shorten-card" aria-labelledby="shorten-heading">
          <h2 id="shorten-heading" className="card__title">
            Shorten a URL
          </h2>
          <ShortenForm onSubmit={shorten} />
        </section>

        {lastCreated && <ResultBanner result={lastCreated} onDismiss={clearLastCreated} />}

        {error && (
          <div className="banner banner--error" role="alert">
            <strong>Error:</strong> {error}
          </div>
        )}

        <section className="card" aria-labelledby="list-heading">
          <h2 id="list-heading" className="card__title">
            All shortened URLs
            {totalCount > 0 && <span className="badge">{totalCount}</span>}
          </h2>

          {listStatus === 'loading' && <p className="loading">Loading shortened URLs…</p>}
          {listStatus === 'error' && (
            <div className="load-error">
              <p>Couldn't load your shortened URLs.</p>
              <button type="button" className="btn-secondary" onClick={reload}>
                Try again
              </button>
            </div>
          )}
          {listStatus === 'ready' && (
            <div>
              <UrlTable
                urls={urls}
                onDelete={deleteUrl}
                deleting={deleting}
                sort={{ order, onOrderChange: setOrder }}
              />
              <Pagination
                page={page}
                totalPages={totalPages}
                totalCount={totalCount}
                onPageChange={setPage}
                pageSize={pageSize}
                onPageSizeChange={setPageSize}
              />
            </div>
          )}
        </section>
      </main>

      <footer className="app-footer">
        <p>Snip URL Shortener</p>
      </footer>
    </div>
  );
}

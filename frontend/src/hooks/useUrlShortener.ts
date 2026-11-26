import { useState, useCallback, useEffect, useRef } from 'react';
import { api, HttpError } from '../services/api';
import type { ShortenUrlResponse, UrlListItem } from '../types/api';

interface UseUrlShortenerReturn {
  urls: UrlListItem[];
  loading: boolean;
  error: string | null;
  lastCreated: ShortenUrlResponse | null;
  shorten: (fullUrl: string, customAlias?: string) => Promise<void>;
  deleteUrl: (alias: string) => Promise<void>;
  clearLastCreated: () => void;
  deleting: ReadonlySet<string>;
  page: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
}

export function useUrlShortener(): UseUrlShortenerReturn {
  const [urls, setUrls] = useState<UrlListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<ShortenUrlResponse | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const inFlight = useRef(new Set<string>());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const fetchPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listPage(page, pageSize);
      // The page no longer exists (e.g. its last row was deleted): move to the last page that
      // does. Changing `page` re-runs the effect, which fetches it.
      if (data.items.length === 0 && page > 1) {
        setPage(Math.max(1, data.totalPages));
        return;
      }
      setUrls(data.items);
      setTotalPages(data.totalPages);
      setTotalCount(data.totalCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load URLs.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    fetchPage();
  }, [fetchPage]);

  const shorten = useCallback(
    async (fullUrl: string, customAlias?: string) => {
      setError(null);
      setLastCreated(null);
      try {
        const result = await api.shorten({
          fullUrl,
          customAlias: customAlias || undefined,
        });
        setLastCreated(result);
        // Newest URLs are on page 1. If we're elsewhere, changing `page` makes the effect fetch
        // it; calling fetchPage() here too would fetch the old page as well.
        if (page !== 1) {
          setPage(1);
        } else {
          await fetchPage();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to shorten URL.');
      }
    },
    [fetchPage, page],
  );

  const deleteUrl = useCallback(
    async (alias: string) => {
      if (inFlight.current.has(alias)) return;
      inFlight.current.add(alias);
      setDeleting((prev) => new Set(prev).add(alias));
      setError(null);
      try {
        await api.delete(alias);
        await fetchPage();
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) {
          await fetchPage();
          return;
        }
        setError(e instanceof Error ? e.message : 'Failed to delete URL.');
      } finally {
        inFlight.current.delete(alias);
        setDeleting((prev) => {
          const next = new Set(prev);
          next.delete(alias);
          return next;
        });
      }
    },
    [fetchPage],
  );

  const clearLastCreated = useCallback(() => setLastCreated(null), []);

  // A new page size changes which rows each page holds, so start again from page 1.
  const setPageSize = useCallback((newPageSize: number) => {
    setPageSizeState(newPageSize);
    setPage(1);
  }, []);

  return {
    urls,
    loading,
    error,
    lastCreated,
    shorten,
    deleteUrl,
    clearLastCreated,
    deleting,
    page,
    pageSize,
    totalPages,
    totalCount,
    setPage,
    setPageSize,
  };
}

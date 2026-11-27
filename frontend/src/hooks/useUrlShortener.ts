import { useState, useCallback, useEffect, useRef } from 'react';
import { api, HttpError } from '../services/api';
import type { ShortenUrlResponse, SortOrder, UrlListItem } from '../types/api';

export type ListStatus = 'loading' | 'error' | 'ready';

interface UseUrlShortenerReturn {
  urls: UrlListItem[];
  listStatus: ListStatus;
  error: string | null;
  lastCreated: ShortenUrlResponse | null;
  shorten: (fullUrl: string, customAlias?: string) => Promise<boolean>;
  deleteUrl: (alias: string) => Promise<void>;
  reload: () => Promise<void>;
  clearLastCreated: () => void;
  deleting: ReadonlySet<string>;
  page: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
  order: SortOrder;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
  setOrder: (order: SortOrder) => void;
}

export function useUrlShortener(): UseUrlShortenerReturn {
  const [urls, setUrls] = useState<UrlListItem[]>([]);
  const [listStatus, setListStatus] = useState<ListStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<ShortenUrlResponse | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const inFlight = useRef(new Set<string>());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [order, setOrderState] = useState<SortOrder>('desc');

  const fetchPage = useCallback(async () => {
    try {
      const data = await api.listPage(page, pageSize, order);
      // The page no longer exists (e.g. its last row was deleted): move to the last page that
      // does. Changing `page` re-runs the effect, which fetches it.
      if (data.items.length === 0 && page > 1) {
        setPage(Math.max(1, data.totalPages));
        return;
      }
      setUrls(data.items);
      setTotalPages(data.totalPages);
      setTotalCount(data.totalCount);
      setListStatus('ready');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load URLs.');
      setListStatus((status) => (status === 'ready' ? 'ready' : 'error'));
    }
  }, [page, pageSize, order]);

  useEffect(() => {
    fetchPage();
  }, [fetchPage]);

  const shorten = useCallback(
    async (fullUrl: string, customAlias?: string): Promise<boolean> => {
      setError(null);
      setLastCreated(null);
      try {
        const result = await api.shorten({
          fullUrl,
          customAlias: customAlias || undefined,
        });
        setLastCreated(result);

        // Go to the page the new URL is on: the first page if newest first, the last if oldest first.
        // If that's a different page, changing `page` makes the effect fetch it; calling fetchPage()
        // here too would fetch the old page as well.
        const targetPage =
          order === 'desc' ? 1 : Math.max(1, Math.ceil((totalCount + 1) / pageSize));
        if (page !== targetPage) {
          setPage(targetPage);
        } else {
          await fetchPage();
        }
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to shorten URL.');
        return false;
      }
    },
    [fetchPage, page, order, totalCount, pageSize],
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

  const reload = useCallback(async () => {
    setListStatus('loading');
    setError(null);
    await fetchPage();
  }, [fetchPage]);

  const clearLastCreated = useCallback(() => setLastCreated(null), []);

  // A new page size changes which rows each page holds, so start again from page 1.
  const setPageSize = useCallback((newPageSize: number) => {
    setPageSizeState(newPageSize);
    setPage(1);
  }, []);

  // Reversing the order changes which rows each page holds, so start again from page 1.
  const setOrder = useCallback((newOrder: SortOrder) => {
    setOrderState(newOrder);
    setPage(1);
  }, []);

  return {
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
    pageSize,
    totalPages,
    totalCount,
    order,
    setPage,
    setPageSize,
    setOrder,
  };
}

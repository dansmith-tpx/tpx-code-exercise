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
}

export function useUrlShortener(): UseUrlShortenerReturn {
  const [urls, setUrls] = useState<UrlListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<ShortenUrlResponse | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const inFlight = useRef(new Set<string>());

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listAll();
      setUrls(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load URLs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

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
        // Refresh the list
        await fetchAll();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to shorten URL.');
      }
    },
    [fetchAll],
  );

  const deleteUrl = useCallback(async (alias: string) => {
    if (inFlight.current.has(alias)) return;
    inFlight.current.add(alias);
    setDeleting((prev) => new Set(prev).add(alias));
    setError(null);
    const removeFromList = () => setUrls((prev) => prev.filter((u) => u.alias !== alias));
    try {
      await api.delete(alias);
      removeFromList();
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        removeFromList();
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
  }, []);

  const clearLastCreated = useCallback(() => setLastCreated(null), []);

  return {
    urls,
    loading,
    error,
    lastCreated,
    shorten,
    deleteUrl,
    clearLastCreated,
    deleting,
  };
}

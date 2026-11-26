import type {
  PagedResult,
  ShortenUrlRequest,
  ShortenUrlResponse,
  SortOrder,
  UrlListItem,
} from '../types/api';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

/** Error thrown for non-2xx responses; keeps the HTTP status so callers can branch on it. */
export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // ignore parse errors
    }
    throw new HttpError(message, res.status);
  }
  // 204 No Content has no body
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  shorten(request: ShortenUrlRequest): Promise<ShortenUrlResponse> {
    return fetch(`${API_BASE}/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    }).then((r) => handleResponse<ShortenUrlResponse>(r));
  },

  listPage(
    page: number,
    pageSize: number,
    order: SortOrder = 'desc',
  ): Promise<PagedResult<UrlListItem>> {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      order,
    });
    return fetch(`${API_BASE}/urls?${query}`).then((r) =>
      handleResponse<PagedResult<UrlListItem>>(r),
    );
  },

  delete(alias: string): Promise<void> {
    return fetch(`${API_BASE}/${encodeURIComponent(alias)}`, {
      method: 'DELETE',
    }).then((r) => handleResponse<void>(r));
  },
};

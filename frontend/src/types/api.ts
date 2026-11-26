export interface ShortenUrlRequest {
  fullUrl: string;
  customAlias?: string;
}

export interface ShortenUrlResponse {
  alias: string;
  fullUrl: string;
  shortUrl: string;
}

export interface UrlListItem {
  alias: string;
  fullUrl: string;
  shortUrl: string;
  /** ISO 8601 UTC timestamp, e.g. "2026-11-26T20:28:03.05873Z" */
  createdAt: string;
}

export interface ApiError {
  error: string;
}

/** Order of the URL list by creation date: 'desc' is newest first, 'asc' oldest first. */
export type SortOrder = 'asc' | 'desc';

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
}

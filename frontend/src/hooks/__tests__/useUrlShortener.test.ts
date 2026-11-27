import { renderHook, act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, HttpError } from '../../services/api';
import { useUrlShortener } from '../useUrlShortener';
import type { UrlListItem } from '../../types/api';

const toItem = (alias: string): UrlListItem => ({
  alias,
  fullUrl: `https://${alias}.example.com`,
  shortUrl: `http://localhost:3000/${alias}`,
  createdAt: '2026-11-26T12:00:00Z',
});

/**
 * In-memory stand-in for the API: holds aliases newest-first and pages them the same way
 * the backend does, so the tests exercise real paging maths rather than canned responses.
 */
function fakeApi(count: number) {
  let aliases = Array.from({ length: count }, (_, i) => `url${count - i}`);

  const listPage = vi
    .spyOn(api, 'listPage')
    .mockImplementation(async (page, pageSize, order = 'desc') => {
      const sorted = order === 'desc' ? aliases : [...aliases].reverse();
      return {
        items: sorted.slice((page - 1) * pageSize, page * pageSize).map(toItem),
        page,
        pageSize,
        totalCount: aliases.length,
        totalPages: Math.ceil(aliases.length / pageSize),
      };
    });

  const remove = vi.spyOn(api, 'delete').mockImplementation(async (alias) => {
    aliases = aliases.filter((a) => a !== alias);
  });

  const shorten = vi.spyOn(api, 'shorten').mockImplementation(async ({ fullUrl, customAlias }) => {
    const alias = customAlias ?? `new${aliases.length + 1}`;
    aliases = [alias, ...aliases];
    return { alias, fullUrl, shortUrl: `http://localhost:3000/${alias}` };
  });

  /** The (page, pageSize) pairs requested since the last reset. */
  const requests = () => listPage.mock.calls.map(([page, pageSize]) => [page, pageSize]);

  return { listPage, remove, shorten, requests };
}

/** Renders the hook and waits for the first page to load. */
async function renderLoaded() {
  const hook = renderHook(() => useUrlShortener());
  await waitFor(() => expect(hook.result.current.urls.length).toBeGreaterThan(0));
  return hook;
}

/** Moves to a page and waits until its rows are showing. */
async function goToPage(result: { current: ReturnType<typeof useUrlShortener> }, page: number) {
  const before = result.current.urls;
  act(() => result.current.setPage(page));
  await waitFor(() => expect(result.current.page).toBe(page));
  await waitFor(() => expect(result.current.urls).not.toBe(before));
}

describe('useUrlShortener', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is loading until the first page arrives, then ready', async () => {
    fakeApi(3);
    const { result } = renderHook(() => useUrlShortener());

    expect(result.current.listStatus).toBe('loading');
    await waitFor(() => expect(result.current.listStatus).toBe('ready'));
    expect(result.current.urls).toHaveLength(3);
  });

  it('reports an error when the first load fails, and reload recovers', async () => {
    const fake = fakeApi(3);
    fake.listPage.mockRejectedValueOnce(new Error('Network down'));
    const { result } = renderHook(() => useUrlShortener());

    await waitFor(() => expect(result.current.listStatus).toBe('error'));
    expect(result.current.error).toBe('Network down');

    await act(() => result.current.reload());

    expect(result.current.listStatus).toBe('ready');
    expect(result.current.error).toBeNull();
    expect(result.current.urls).toHaveLength(3);
  });

  it('keeps the loaded rows when a later fetch fails, and clears the error once one succeeds', async () => {
    const fake = fakeApi(25);
    const { result } = await renderLoaded();
    fake.listPage.mockRejectedValueOnce(new HttpError('Server error', 500));

    act(() => result.current.setPage(2));

    await waitFor(() => expect(result.current.error).toBe('Server error'));
    expect(result.current.listStatus).toBe('ready');
    expect(result.current.urls[0]?.alias).toBe('url25');

    await goToPage(result, 3);

    expect(result.current.error).toBeNull();
    expect(result.current.urls[0]?.alias).toBe('url5');
  });

  it('loads the first page with totals', async () => {
    fakeApi(25);
    const { result } = await renderLoaded();

    expect(result.current.page).toBe(1);
    expect(result.current.urls.map((u) => u.alias)).toEqual(
      Array.from({ length: 10 }, (_, i) => `url${25 - i}`),
    );
    expect(result.current.totalCount).toBe(25);
    expect(result.current.totalPages).toBe(3);
  });

  it('refetches the current page after a delete, not page 1', async () => {
    const fake = fakeApi(25);
    const { result } = await renderLoaded();
    await goToPage(result, 2);
    fake.listPage.mockClear();

    await act(() => result.current.deleteUrl('url15'));

    expect(fake.requests()).toEqual([[2, 10]]);
    expect(result.current.page).toBe(2);
    expect(result.current.urls.map((u) => u.alias)).not.toContain('url15');
    expect(result.current.totalCount).toBe(24);
  });

  it('moves back a page when deleting the last row of the last page', async () => {
    fakeApi(21); // page 3 holds a single row: url1
    const { result } = await renderLoaded();
    await goToPage(result, 3);
    expect(result.current.urls.map((u) => u.alias)).toEqual(['url1']);

    await act(() => result.current.deleteUrl('url1'));

    await waitFor(() => expect(result.current.page).toBe(2));
    await waitFor(() => expect(result.current.urls).toHaveLength(10));
    expect(result.current.totalPages).toBe(2);
    expect(result.current.totalCount).toBe(20);
  });

  it('after shortening from a later page, fetches only page 1', async () => {
    const fake = fakeApi(25);
    const { result } = await renderLoaded();
    await goToPage(result, 3);
    fake.listPage.mockClear();

    await act(() => result.current.shorten('https://new.example.com', 'brand-new'));

    await waitFor(() => expect(result.current.urls[0]?.alias).toBe('brand-new'));
    expect(result.current.page).toBe(1);
    expect(fake.requests()).toEqual([[1, 10]]); // not page 3 as well
    expect(result.current.lastCreated?.alias).toBe('brand-new');
  });

  it('resets to page 1 when the page size changes', async () => {
    const fake = fakeApi(25);
    const { result } = await renderLoaded();
    await goToPage(result, 3);
    fake.listPage.mockClear();

    act(() => result.current.setPageSize(5));

    await waitFor(() => expect(result.current.urls).toHaveLength(5));
    expect(result.current.page).toBe(1);
    expect(result.current.pageSize).toBe(5);
    expect(result.current.totalPages).toBe(5);
    expect(fake.requests()).toEqual([[1, 5]]);
  });

  it('changing the sort order requests that order and resets to page 1', async () => {
    const fake = fakeApi(25);
    const { result } = await renderLoaded();
    await goToPage(result, 3);
    fake.listPage.mockClear();

    act(() => result.current.setOrder('asc'));

    await waitFor(() => expect(result.current.urls[0]?.alias).toBe('url1'));
    expect(result.current.order).toBe('asc');
    expect(result.current.page).toBe(1);
    expect(fake.listPage.mock.calls).toEqual([[1, 10, 'asc']]);
  });

  it('after shortening while sorted oldest first, shows the last page where the new URL is', async () => {
    const fake = fakeApi(20); // 2 full pages; the new URL makes a third
    const { result } = await renderLoaded();
    act(() => result.current.setOrder('asc'));
    await waitFor(() => expect(result.current.urls[0]?.alias).toBe('url1'));
    fake.listPage.mockClear();

    await act(() => result.current.shorten('https://new.example.com', 'brand-new'));

    await waitFor(() => expect(result.current.page).toBe(3));
    await waitFor(() => expect(result.current.urls.map((u) => u.alias)).toEqual(['brand-new']));
    expect(fake.listPage.mock.calls).toEqual([[3, 10, 'asc']]);
  });

  it('reports whether shortening succeeded, so the form knows whether to clear', async () => {
    const fake = fakeApi(3);
    const { result } = await renderLoaded();

    let succeeded!: boolean;
    await act(async () => {
      succeeded = await result.current.shorten('https://new.example.com', 'brand-new');
    });
    expect(succeeded).toBe(true);

    fake.shorten.mockRejectedValueOnce(
      new HttpError("The alias 'brand-new' is already taken.", 400),
    );
    await act(async () => {
      succeeded = await result.current.shorten('https://other.example.com', 'brand-new');
    });
    expect(succeeded).toBe(false);
    expect(result.current.error).toBe("The alias 'brand-new' is already taken.");
  });

  it('treats a 404 on delete as already deleted: refreshes without an error', async () => {
    const fake = fakeApi(3);
    const { result } = await renderLoaded();
    fake.remove.mockRejectedValueOnce(new HttpError("No URL found for alias 'url3'.", 404));
    fake.listPage.mockClear();

    await act(() => result.current.deleteUrl('url3'));

    expect(result.current.error).toBeNull();
    expect(fake.requests()).toEqual([[1, 10]]);
  });

  it('shows an error and keeps the list when a delete fails for another reason', async () => {
    const fake = fakeApi(3);
    const { result } = await renderLoaded();
    fake.remove.mockRejectedValueOnce(new HttpError('Server error', 500));

    await act(() => result.current.deleteUrl('url3'));

    expect(result.current.error).toBe('Server error');
    expect(result.current.listStatus).toBe('ready');
    expect(result.current.urls.map((u) => u.alias)).toContain('url3');
    expect(result.current.deleting.has('url3')).toBe(false);
  });

  it('keeps the row marked as deleting until the refreshed list has loaded', async () => {
    const fake = fakeApi(3);
    const { result } = await renderLoaded();

    // Hold the refetch after the delete so we can look at the state in between
    let releaseRefetch!: () => void;
    const original = fake.listPage.getMockImplementation()!;
    fake.listPage.mockImplementationOnce(async (page, pageSize) => {
      await new Promise<void>((resolve) => (releaseRefetch = resolve));
      return original(page, pageSize);
    });

    let deletion!: Promise<void>;
    act(() => {
      deletion = result.current.deleteUrl('url3');
    });
    await waitFor(() => expect(releaseRefetch).toBeDefined());
    expect(result.current.deleting.has('url3')).toBe(true);

    await act(async () => {
      releaseRefetch();
      await deletion;
    });
    expect(result.current.deleting.has('url3')).toBe(false);
  });

  it('ignores a second delete of the same URL while the first is in progress', async () => {
    const fake = fakeApi(3);
    const { result } = await renderLoaded();

    await act(async () => {
      const first = result.current.deleteUrl('url3');
      const second = result.current.deleteUrl('url3');
      await Promise.all([first, second]);
    });

    expect(fake.remove).toHaveBeenCalledTimes(1);
  });
});

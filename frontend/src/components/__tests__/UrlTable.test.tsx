import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { UrlTable } from '../UrlTable';
import type { SortOrder, UrlListItem } from '../../types/api';

const mockUrls: UrlListItem[] = [
  {
    alias: 'abc',
    fullUrl: 'https://example.com',
    shortUrl: 'http://localhost:8080/abc',
    createdAt: '2026-11-26T20:28:03Z',
  },
  {
    alias: 'def',
    fullUrl: 'https://another.com/path',
    shortUrl: 'http://localhost:8080/def',
    createdAt: '2026-11-25T09:15:00Z',
  },
];

describe('UrlTable', () => {
  it('shows empty state when there are no URLs', () => {
    render(
      <UrlTable
        urls={[]}
        onDelete={vi.fn()}
        deleting={new Set()}
        sort={{ order: 'desc', onOrderChange: vi.fn() }}
      />,
    );
    expect(screen.getByText(/no shortened urls yet/i)).toBeInTheDocument();
  });

  it('renders a row for each URL', () => {
    render(
      <UrlTable
        urls={mockUrls}
        onDelete={vi.fn()}
        deleting={new Set()}
        sort={{ order: 'desc', onOrderChange: vi.fn() }}
      />,
    );
    expect(screen.getByText('http://localhost:8080/abc')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:8080/def')).toBeInTheDocument();
  });

  it('shows when each URL was created', () => {
    const { container } = render(
      <UrlTable
        urls={mockUrls}
        onDelete={vi.fn()}
        deleting={new Set()}
        sort={{ order: 'desc', onOrderChange: vi.fn() }}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Created' })).toBeInTheDocument();

    // The visible text depends on the test machine's locale, so check the machine-readable value
    // and that it renders the same text the formatter produces.
    // jsdom doesn't expose a 'time' role, so query the element directly
    const [first] = container.querySelectorAll('time');
    expect(first).toHaveAttribute('dateTime', '2026-11-26T20:28:03Z');
    expect(first).toHaveTextContent(
      new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date('2026-11-26T20:28:03Z'),
      ),
    );
  });

  it('marks the Created column with the current sort order', () => {
    const sort = (order: SortOrder) => ({ order, onOrderChange: vi.fn() });
    const { rerender } = render(
      <UrlTable urls={mockUrls} onDelete={vi.fn()} deleting={new Set()} sort={sort('desc')} />,
    );
    expect(screen.getByRole('columnheader', { name: /created/i })).toHaveAttribute(
      'aria-sort',
      'descending',
    );

    rerender(
      <UrlTable urls={mockUrls} onDelete={vi.fn()} deleting={new Set()} sort={sort('asc')} />,
    );
    expect(screen.getByRole('columnheader', { name: /created/i })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
  });

  it('toggles the sort order when the Created header is clicked', () => {
    const onOrderChange = vi.fn();
    const { rerender } = render(
      <UrlTable
        urls={mockUrls}
        onDelete={vi.fn()}
        deleting={new Set()}
        sort={{ order: 'desc', onOrderChange }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /created/i }));
    expect(onOrderChange).toHaveBeenLastCalledWith('asc');

    rerender(
      <UrlTable
        urls={mockUrls}
        onDelete={vi.fn()}
        deleting={new Set()}
        sort={{ order: 'asc', onOrderChange }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /created/i }));
    expect(onOrderChange).toHaveBeenLastCalledWith('desc');
  });

  it('calls onDelete with the alias when delete is clicked', () => {
    const onDelete = vi.fn();
    render(
      <UrlTable
        urls={mockUrls}
        onDelete={onDelete}
        deleting={new Set()}
        sort={{ order: 'desc', onOrderChange: vi.fn() }}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /delete/i })[0]);
    expect(onDelete).toHaveBeenCalledWith('abc');
  });

  it('disables the delete button and shows progress for a URL being deleted', () => {
    render(
      <UrlTable
        urls={mockUrls}
        onDelete={vi.fn()}
        deleting={new Set(['abc'])}
        sort={{ order: 'desc', onOrderChange: vi.fn() }}
      />,
    );

    const abcButton = screen.getByRole('button', { name: 'Delete abc' });
    expect(abcButton).toBeDisabled();
    expect(abcButton).toHaveTextContent('Deleting…');

    // Other rows are unaffected
    const defButton = screen.getByRole('button', { name: 'Delete def' });
    expect(defButton).toBeEnabled();
    expect(defButton).toHaveTextContent('Delete');
  });

  it('does not call onDelete when clicking a URL that is already being deleted', () => {
    const onDelete = vi.fn();
    render(
      <UrlTable
        urls={mockUrls}
        onDelete={onDelete}
        deleting={new Set(['abc'])}
        sort={{ order: 'desc', onOrderChange: vi.fn() }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete abc' }));
    expect(onDelete).not.toHaveBeenCalled();
  });
});

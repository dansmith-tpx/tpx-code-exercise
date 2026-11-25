import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { UrlTable } from '../UrlTable';
import type { UrlListItem } from '../../types/api';

const mockUrls: UrlListItem[] = [
  {
    alias: 'abc',
    fullUrl: 'https://example.com',
    shortUrl: 'http://localhost:8080/abc',
  },
  {
    alias: 'def',
    fullUrl: 'https://another.com/path',
    shortUrl: 'http://localhost:8080/def',
  },
];

describe('UrlTable', () => {
  it('shows empty state when there are no URLs', () => {
    render(<UrlTable urls={[]} onDelete={vi.fn()} deleting={new Set()} />);
    expect(screen.getByText(/no shortened urls yet/i)).toBeInTheDocument();
  });

  it('renders a row for each URL', () => {
    render(<UrlTable urls={mockUrls} onDelete={vi.fn()} deleting={new Set()} />);
    expect(screen.getByText('http://localhost:8080/abc')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:8080/def')).toBeInTheDocument();
  });

  it('calls onDelete with the alias when delete is clicked', () => {
    const onDelete = vi.fn();
    render(<UrlTable urls={mockUrls} onDelete={onDelete} deleting={new Set()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /delete/i })[0]);
    expect(onDelete).toHaveBeenCalledWith('abc');
  });

  it('disables the delete button and shows progress for a URL being deleted', () => {
    render(<UrlTable urls={mockUrls} onDelete={vi.fn()} deleting={new Set(['abc'])} />);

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
    render(<UrlTable urls={mockUrls} onDelete={onDelete} deleting={new Set(['abc'])} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete abc' }));
    expect(onDelete).not.toHaveBeenCalled();
  });
});

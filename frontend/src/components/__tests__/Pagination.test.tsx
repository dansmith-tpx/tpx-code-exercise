import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Pagination } from '../Pagination';

type Props = Parameters<typeof Pagination>[0];

// Defaults describe 25 URLs at 10 per page (3 pages), on page 1.
function renderPagination(overrides: Partial<Props> = {}) {
  const props: Props = {
    page: 1,
    totalPages: 3,
    totalCount: 25,
    pageSize: 10,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<Pagination {...props} />), props };
}

describe('Pagination', () => {
  it('renders nothing when there are no URLs', () => {
    const { container } = renderPagination({ totalPages: 0, totalCount: 0 });
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when every page size fits all URLs on one page', () => {
    const { container } = renderPagination({ totalPages: 1, totalCount: 5 });
    expect(container.firstChild).toBeNull();
  });

  it('shows only the page size selector when all URLs fit on one page', () => {
    // e.g. 30 URLs with page size 50: the selector must stay so the size can be changed back
    renderPagination({ totalPages: 1, totalCount: 30, pageSize: 50 });
    expect(screen.getByLabelText('Page size:')).toBeInTheDocument();
    expect(screen.queryByText('Previous')).not.toBeInTheDocument();
    expect(screen.queryByText('Next')).not.toBeInTheDocument();
    expect(screen.queryByText(/Page \d+ of/)).not.toBeInTheDocument();
  });

  it('renders pagination controls when totalPages is greater than 1', () => {
    renderPagination();
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByText('Previous')).toBeInTheDocument();
    expect(screen.getByText('Next')).toBeInTheDocument();
    expect(screen.getByText('Previous')).toBeDisabled();
    expect(screen.getByText('Next')).not.toBeDisabled();
  });

  it('disables the Next button on the last page', () => {
    renderPagination({ page: 3 });
    expect(screen.getByText('Next')).toBeDisabled();
    expect(screen.getByText('Previous')).not.toBeDisabled();
  });

  it('calls onPageChange with the correct page number when buttons are clicked', () => {
    const { props } = renderPagination({ page: 2 });
    fireEvent.click(screen.getByText('Previous'));
    expect(props.onPageChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByText('Next'));
    expect(props.onPageChange).toHaveBeenCalledWith(3);
  });

  it('disables the Previous button on the first page', () => {
    renderPagination({ page: 1 });
    expect(screen.getByText('Previous')).toBeDisabled();
    expect(screen.getByText('Next')).not.toBeDisabled();
  });

  it('renders the correct page number', () => {
    renderPagination({ page: 2 });
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('calls onPageSizeChange with the correct page size when changed', () => {
    const { props } = renderPagination();
    fireEvent.change(screen.getByLabelText('Page size:'), { target: { value: '20' } });
    expect(props.onPageSizeChange).toHaveBeenCalledTimes(1);
    expect(props.onPageSizeChange).toHaveBeenCalledWith(20); // a number, not the string '20'
  });

  it('renders the page size select with the correct value', () => {
    renderPagination({ pageSize: 10 });
    expect(screen.getByLabelText('Page size:')).toHaveValue('10');
  });
});

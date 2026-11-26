export const PAGE_SIZES = [5, 10, 20, 50];

interface PaginationProps {
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
  onPageChange: (newPage: number) => void;
  onPageSizeChange: (newPageSize: number) => void;
}

export function Pagination({
  page,
  totalPages,
  totalCount,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  // With this few URLs every page size shows everything on one page, so there's nothing to control.
  if (totalCount <= PAGE_SIZES[0]) return null;

  return (
    <nav className="pagination" aria-label="Pagination">
      {/* Keep the page-size selector visible even when everything fits on one page,
          otherwise picking a large size would hide the control needed to change it back. */}
      {totalPages > 1 && (
        <>
          <button
            className="page-button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          >
            Previous
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            className="page-button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
          >
            Next
          </button>
        </>
      )}
      <label>
        Page size:
        <select value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}

import type { UrlListItem } from '../types/api';

// Shown in the viewer's own locale and time zone, e.g. "26 Nov 2026, 20:28"
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

interface UrlTableProps {
  urls: UrlListItem[];
  onDelete: (alias: string) => void;
  deleting: ReadonlySet<string>;
}

export function UrlTable({ urls, onDelete, deleting }: UrlTableProps) {
  return (
    <div className="url-table-wrapper">
      <table className="url-table">
        <thead>
          <tr>
            <th>Alias</th>
            <th>Short URL</th>
            <th>Full URL</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {urls.map((url) => (
            <UrlTableRow
              key={url.alias}
              url={url}
              onDelete={onDelete}
              isDeleting={deleting.has(url.alias)}
            />
          ))}

          {urls.length === 0 && (
            <tr>
              <td colSpan={5} className="empty-state">
                No Shortened URLs yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

interface UrlTableRowProps {
  url: UrlListItem;
  onDelete: (alias: string) => void;
  isDeleting: boolean;
}

function UrlTableRow({
  url: { alias, fullUrl, shortUrl, createdAt },
  onDelete,
  isDeleting,
}: UrlTableRowProps) {
  return (
    <tr>
      <td>{alias}</td>
      <td>
        <a className="short-url-link" href={shortUrl} target="_blank" rel="noopener noreferrer">
          {shortUrl}
        </a>
      </td>
      <td>
        <a className="full-url" href={fullUrl} target="_blank" rel="noopener noreferrer">
          {fullUrl}
        </a>
      </td>
      <td className="created-cell">
        <time dateTime={createdAt}>{dateFormat.format(new Date(createdAt))}</time>
      </td>
      <td className="actions-cell">
        <button
          className="btn-danger"
          disabled={isDeleting}
          onClick={() => onDelete(alias)}
          aria-label={`Delete ${alias}`}
        >
          {isDeleting ? 'Deleting…' : 'Delete'}
        </button>
      </td>
    </tr>
  );
}

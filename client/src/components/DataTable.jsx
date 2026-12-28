import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from './Button.jsx';
import { EmptyState, ErrorState, Skeleton } from './States.jsx';

// columns: [{ key, header, render?, align?: 'right', className?, wide?, phone?, phoneLabel? }]
// A "wide" column is a detail that gives way when the table gets narrow.
// On phones each row becomes a few lines (index.css), and "phone" says where a cell goes: 'title',
// 'end' (top right), 'block' (its own line), or by default joined into one grey line.
// The roles are spelled out because browsers drop them from tables that are not laid out as tables.
export function DataTable({ columns, rows, rowKey = (row) => row.id, query, empty, label }) {
  if (query?.isError && !rows) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!rows) {
    return (
      <div className="p-4">
        <Skeleton rows={6} />
      </div>
    );
  }
  if (rows.length === 0) return empty ?? <EmptyState title="Chưa có dữ liệu" />;
  return (
    // "relative" keeps hidden header text, which is positioned, inside the scrolling area.
    <div
      role="region"
      aria-label={`${label}, cuộn ngang được`}
      tabIndex={0}
      className="table-frame relative overflow-x-auto"
    >
      <table
        role="table"
        aria-label={label}
        className="data-table w-full border-collapse text-left"
      >
        <thead role="rowgroup">
          <tr role="row" className="border-b border-line bg-ground/70 text-sm text-muted">
            {columns.map(({ key, header, align, wide }) => (
              <th
                key={key}
                role="columnheader"
                scope="col"
                data-wide={wide}
                className={`font-medium whitespace-nowrap ${align === 'right' ? 'text-right' : ''}`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              role="row"
              className="border-b border-line transition-colors last:border-0 hover:bg-ground/70"
            >
              {columns.map(({ key, render, align, className = '', wide, phone, phoneLabel }) => (
                <td
                  key={key}
                  role="cell"
                  data-cell={wide ? 'wide' : (phone ?? (key === 'actions' ? 'actions' : 'meta'))}
                  data-wide={wide}
                  data-label={phoneLabel && `${phoneLabel} `}
                  className={`${align === 'right' ? 'text-right tabular-nums' : ''} ${className}`}
                >
                  {render ? render(row) : row[key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pageSize, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const first = (page - 1) * pageSize + 1;
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-line py-1 pr-2 pl-4 text-sm text-muted">
      <span className="tabular-nums">
        {first}–{Math.min(total, page * pageSize)} trong {total}
      </span>
      {pages > 1 && (
        <span className="flex items-center">
          <IconButton
            icon={ChevronLeft}
            label="Trang trước"
            disabled={page <= 1}
            onClick={() => onChange(page - 1)}
          />
          <span className="tabular-nums">
            {page}/{pages}
          </span>
          <IconButton
            icon={ChevronRight}
            label="Trang sau"
            disabled={page >= pages}
            onClick={() => onChange(page + 1)}
          />
        </span>
      )}
    </div>
  );
}

import { Link } from 'react-router';

export function PageHeader({ title, note, children }) {
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {note && <p className="mt-1 text-muted">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Card({ title, action, children, className = '', flush = false }) {
  return (
    <section className={`flex flex-col rounded-xl border border-line bg-surface ${className}`}>
      {title && (
        <header className="flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <h2 className="font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={`grow ${flush ? '' : 'p-4'}`}>{children}</div>
    </section>
  );
}

// Peer figures in one divided panel. Items: { label, value, note, link: { to, text } }.
export function StatRow({ items }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {items.map(({ label, value, note, link }) => (
        <div
          key={label}
          className={`relative bg-surface px-4 py-3 ${link ? 'transition-colors hover:bg-ground' : ''}`}
        >
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
          {note && <dd className="text-sm text-muted">{note}</dd>}
          {link && (
            <dd className="text-sm">
              <Link
                to={link.to}
                className="font-medium text-primary underline-offset-4 after:absolute after:inset-0 hover:underline"
              >
                {link.text}
              </Link>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

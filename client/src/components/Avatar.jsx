// "Trần Minh Anh" becomes "TA". Decoration only: the full name is always next to it.
const initialsOf = (fullName) => {
  const words = fullName.trim().split(/\s+/);
  return (words[0][0] + (words.length > 1 ? words.at(-1)[0] : '')).toUpperCase();
};

export function Avatar({ name }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary"
    >
      {initialsOf(name)}
    </span>
  );
}

export function Person({ name, children }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={name} />
      <span className="min-w-0 leading-snug">
        <span className="block font-medium">{name}</span>
        <span className="block text-sm text-muted tabular-nums">{children}</span>
      </span>
    </span>
  );
}

// Totals leave an open session out, while counts per student and per meeting include it.
export function OpenSessionNote({ meetings, children }) {
  if (!meetings.some(({ session }) => session?.status === 'open')) return null;
  return (
    <p className="rounded-lg bg-late-soft px-4 py-3 text-late-ink">
      Đang có buổi mở điểm danh: số liệu của từng sinh viên và của buổi đó là tạm thời. {children}
    </p>
  );
}

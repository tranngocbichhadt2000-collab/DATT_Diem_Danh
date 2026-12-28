// The crest of Nguyen Tat Thanh University, cut from the full logo.
export function Logo({ size = 36 }) {
  return <img src="/favicon.svg" width={size} height={size} alt="" className="shrink-0" />;
}

export function SchoolLogo() {
  return (
    <img
      src="/ntt-logo.svg"
      width={268}
      height={64}
      alt="Trường Đại học Nguyễn Tất Thành"
      className="h-auto max-w-full"
    />
  );
}

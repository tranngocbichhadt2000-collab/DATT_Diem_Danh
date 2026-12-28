// The pale ribbons behind the top of a page. The parent needs "relative isolate".
export function Waves() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 flex justify-end overflow-hidden"
    >
      <svg viewBox="0 0 800 200" className="w-full min-w-3xl shrink-0 fill-primary-light">
        <path d="M0 0H800V96C690 180 590 60 440 112S150 200 0 120Z" opacity="0.06" />
        <path d="M260 0H800V140C720 66 640 160 520 116S350 70 260 0Z" opacity="0.07" />
        <path d="M520 0H800V84C740 34 690 104 620 74S560 30 520 0Z" opacity="0.08" />
      </svg>
    </div>
  );
}

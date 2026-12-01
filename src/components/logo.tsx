/**
 * HiggsArena mark: an "H" whose crossbar is a single lime particle.
 * Always on its own off-black tile, so it reads the same in light and dark.
 */
const MARK_PATHS = {
  tile: "#141417",
  edge: "rgb(255 255 255 / 0.09)",
  bars: "#f4f4f5",
  particle: "#c6f432",
};

export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <rect width="32" height="32" rx="9" fill={MARK_PATHS.tile} />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="none" stroke={MARK_PATHS.edge} />
      <path d="M10 8.5v15M22 8.5v15" stroke={MARK_PATHS.bars} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M13.6 16h4.8" stroke={MARK_PATHS.particle} strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-[-0.02em] text-fg">HiggsArena</span>
    </span>
  );
}

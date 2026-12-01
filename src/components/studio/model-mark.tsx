"use client";
import { cn } from "@/lib/cn";
import { PROVIDER_SVG, providerIconKey } from "./provider-icons";

/**
 * Grayscale variant of the HiggsArena "H" for models without a maker logo
 * (Higgsfield's own workflows, custom models). It follows the text color,
 * and the crossbar is dimmed instead of lime so it never reads as the app logo.
 */
function NeutralMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false" className={cn("shrink-0", className)}>
      <rect x="1.75" y="1.75" width="20.5" height="20.5" rx="6" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M8.5 7.5v9M15.5 7.5v9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M11 12h2" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export type MarkModel = { slug?: string | null; name?: string | null; family?: string | null; provider?: string | null; category?: string | null; outputType?: string | null };

/** The mark on a small neutral tile, for lists and cards. */
export function ModelTile({ m, size = 28, className }: { m: MarkModel; size?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-[8px] bg-surface-2 text-fg-muted", className)} style={{ width: size, height: size }}>
      <ModelMark m={m} size={Math.round(size * 0.55)} />
    </span>
  );
}

/** The model maker's logo, or the neutral mark when there is none. */
export function ModelMark({ m, size = 18, className }: { m: MarkModel; size?: number; className?: string }) {
  const key = providerIconKey(m);
  if (key) {
    return (
      <span
        aria-hidden
        className={cn("inline-grid shrink-0 place-items-center text-fg [&>svg]:h-full [&>svg]:w-full", className)}
        style={{ width: size, height: size }}
        // Vendored, static SVG from provider-icons.ts; never user input.
        dangerouslySetInnerHTML={{ __html: PROVIDER_SVG[key]! }}
      />
    );
  }
  return <NeutralMark size={size} className={className} />;
}

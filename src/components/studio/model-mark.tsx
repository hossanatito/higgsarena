"use client";
import { FilmSlate, ImageSquare, PaintBrush, PersonSimpleRun, UserFocus } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";
import { PROVIDER_SVG, providerIconKey } from "./provider-icons";

const GLYPH = { image: ImageSquare, edit: PaintBrush, video: FilmSlate, motion: PersonSimpleRun, character: UserFocus } as const;

export type MarkModel = { slug?: string | null; name?: string | null; family?: string | null; provider?: string | null; category?: string | null; outputType?: string | null };

/**
 * The model maker's logo. Models without a known mark (Higgsfield's own
 * workflows, custom models) fall back to a glyph for their category.
 */
/** The mark on a small neutral tile, for lists and cards. */
export function ModelTile({ m, size = 28, className }: { m: MarkModel; size?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-[8px] bg-surface-2 text-fg-muted", className)} style={{ width: size, height: size }}>
      <ModelMark m={m} size={Math.round(size * 0.55)} />
    </span>
  );
}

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
  const Icon = GLYPH[(m.category ?? m.outputType ?? "image") as keyof typeof GLYPH] ?? ImageSquare;
  return <Icon size={size} aria-hidden className={cn("shrink-0", className)} />;
}

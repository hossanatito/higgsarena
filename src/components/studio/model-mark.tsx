"use client";
import { FilmSlate, ImageSquare, PaintBrush, PersonSimpleRun, UserFocus } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";
import { PROVIDER_SVG, providerIconKey } from "./provider-icons";

const GLYPH = { image: ImageSquare, edit: PaintBrush, video: FilmSlate, motion: PersonSimpleRun, character: UserFocus } as const;

type MarkModel = { provider: string; family: string; name: string; category: string };

/**
 * The model maker's logo. Models without a known mark (Higgsfield's own
 * workflows, custom models) fall back to a glyph for their category.
 */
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
  const Icon = GLYPH[m.category as keyof typeof GLYPH] ?? ImageSquare;
  return <Icon size={size} aria-hidden className={cn("shrink-0", className)} />;
}

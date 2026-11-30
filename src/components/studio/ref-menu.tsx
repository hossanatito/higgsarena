"use client";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { FilmStrip, ImageSquare, SpeakerHigh } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";
import type { RefKind } from "@/lib/prompt-refs";

export type RefMenuItem = {
  key: string;
  section: "attached" | "recent";
  kind: RefKind;
  /** The tag inserted into the prompt; for recent results it is assigned on pick. */
  tag?: string;
  title: string;
  sub: string;
  thumb?: string;
  /** For recent results: the URL attached when picked. */
  url?: string;
};

const ICON = { image: ImageSquare, video: FilmStrip, audio: SpeakerHigh } as const;

/** A small preview that falls back to the media icon if the file can't load (expired, offline). */
function Thumb({ item }: { item: RefMenuItem }) {
  const [failed, setFailed] = useState(false);
  const Icon = ICON[item.kind];
  if (!item.thumb || failed || item.kind === "audio") return <Icon size={16} aria-hidden />;
  return item.kind === "image" ? (
    <img src={item.thumb} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
  ) : (
    <video src={item.thumb} muted playsInline preload="metadata" className="h-full w-full object-cover" onError={() => setFailed(true)} />
  );
}

/**
 * The list that opens when you type "@" in the prompt. Keyboard handling
 * lives in the prompt's onKeyDown; this only renders and reports clicks.
 */
export function RefMenu({ items, active, onPick, onHover, empty }: { items: RefMenuItem[]; active: number; onPick: (i: RefMenuItem) => void; onHover: (i: number) => void; empty: string }) {
  const reduce = useReducedMotion();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const attached = items.filter((i) => i.section === "attached");
  const recent = items.filter((i) => i.section === "recent");

  const row = (item: RefMenuItem) => {
    const i = items.indexOf(item);
    return (
      <li key={item.key} role="option" aria-selected={i === active} id={`ref-opt-${i}`} data-i={i}>
        <button
          type="button"
          tabIndex={-1}
          // Keep focus (and the caret) in the prompt.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(item)}
          onMouseEnter={() => onHover(i)}
          className={cn("flex w-full items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-colors", i === active ? "bg-surface-2" : "hover:bg-surface-2/60")}
        >
          <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[8px] bg-surface-3 text-fg-muted">
            <Thumb item={item} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              {item.tag && <span className="mono rounded-[6px] bg-accent-soft px-1.5 py-px text-[12px] text-accent-text">{item.tag}</span>}
              <span className="fade-x min-w-0 flex-1 whitespace-nowrap text-[13px] font-medium text-fg">{item.title}</span>
            </span>
            <span className="fade-x block whitespace-nowrap text-[12px] text-fg-subtle">{item.sub}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 520, damping: 40 }}
      className="settings-panel absolute right-3 bottom-[calc(100%+8px)] left-3 z-30 overflow-hidden sm:right-auto sm:w-[360px]"
    >
      <ul ref={list} id="ref-menu" role="listbox" aria-label="Reference media" className="scrollbar-none max-h-[300px] overflow-y-auto p-1.5">
        {items.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-fg-muted">{empty}</li>}
        {attached.length > 0 && <li role="presentation" className="px-2 pt-1 pb-1 text-[11px] font-medium text-fg-subtle">Attached</li>}
        {attached.map(row)}
        {recent.length > 0 && <li role="presentation" className="px-2 pt-2 pb-1 text-[11px] font-medium text-fg-subtle">Use a recent result</li>}
        {recent.map(row)}
      </ul>
      <p className="border-t border-border px-3 py-2 text-[11px] text-fg-subtle">Up and down to choose, Enter to insert, Esc to close</p>
    </motion.div>
  );
}

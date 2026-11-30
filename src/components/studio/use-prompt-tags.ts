"use client";
import { useState, type KeyboardEvent, type RefObject } from "react";
import { missingTags, refSlots, type RefKind } from "@/lib/prompt-refs";
import type { RefMenuItem } from "./ref-menu";
import type { ClientGeneration, PublicModel, Values } from "./types";

type Field = PublicModel["fields"][number];

/**
 * @-tags in the prompt: the picker that opens on "@", tag badges for slots,
 * and the check that every tag points at attached media. Picking a recent
 * result attaches it to the next free slot (via `roomFor`) and tags it.
 */
export function usePromptTags({
  model,
  values,
  setValue,
  feed,
  promptRef,
  locked,
  roomFor,
  hasMediaSlots,
  onEdit,
}: {
  model: PublicModel | undefined;
  values: Values;
  setValue: (name: string, v: unknown) => void;
  feed: ClientGeneration[];
  promptRef: RefObject<HTMLTextAreaElement | null>;
  /** The prompt comes from a locked preset template. */
  locked: boolean;
  roomFor: (kind: RefKind, vals?: Values) => Field | undefined;
  hasMediaSlots: boolean;
  /** Called when a tag is inserted (detaches a preset template). */
  onEdit: () => void;
}) {
  const promptField = model?.fields.find((f) => f.kind === "prompt");
  const slots = model ? refSlots(model.fields, values) : [];
  const slotTags = new Map<string, string[]>();
  for (const sl of slots) slotTags.set(sl.field, [...(slotTags.get(sl.field) ?? []), sl.tag]);
  const missing = model ? missingTags([String(values.prompt ?? "")], slots) : [];

  const [mention, setMention] = useState<{ start: number; query: string; at: number } | null>(null);
  const [index, setIndex] = useState(0);

  /** Open, update or close the picker from the text before the caret. */
  const detect = (el: HTMLTextAreaElement) => {
    if (locked) return setMention(null);
    const caret = el.selectionStart ?? 0;
    const m = /(^|\s)@([a-z0-9]{0,12})$/i.exec(el.value.slice(0, caret));
    setMention(m ? { start: caret - m[2]!.length - 1, query: m[2]!.toLowerCase(), at: Date.now() } : null);
    setIndex(0);
  };

  const items: RefMenuItem[] = [];
  if (mention && model) {
    const q = mention.query;
    for (const sl of slots) {
      if (q && !sl.tag.slice(1).startsWith(q) && !sl.label.toLowerCase().includes(q) && !sl.kind.startsWith(q)) continue;
      items.push({ key: `a-${sl.tag}`, section: "attached", kind: sl.kind, tag: sl.tag, title: sl.label, sub: `Attached ${sl.kind === "audio" ? "audio" : sl.kind}`, thumb: sl.url });
    }
    const taken = new Set(slots.map((sl) => sl.url));
    let recent = 0;
    for (const g of feed) {
      if (recent >= 6) break;
      if (g.status !== "completed" || (!g.mirrored && g.expiresAt && new Date(g.expiresAt).getTime() < mention.at)) continue;
      const o = g.outputs.find((x) => x.kind === "image" || x.kind === "video");
      if (!o || taken.has(o.url)) continue;
      const kind = o.kind as RefKind;
      const target = roomFor(kind);
      if (!target) continue;
      if (q && !`${kind} ${g.prompt ?? ""} ${g.modelName}`.toLowerCase().includes(q)) continue;
      items.push({ key: `r-${g.id}`, section: "recent", kind, title: g.prompt?.slice(0, 80) || g.modelName, sub: `${g.modelName.split(" · ")[0]} · adds to ${target.label}`, thumb: o.displayUrl, url: o.url });
      recent++;
    }
  }
  const open = !!mention && !!model && !!promptField;
  const active = Math.min(index, Math.max(0, items.length - 1));
  const empty = hasMediaSlots || slots.length ? (mention?.query ? `Nothing matches @${mention.query}.` : "Add an image or video first, or drop one on the prompt.") : `${model?.family ?? "This model"} doesn't take reference media.`;

  const insert = (tag: string) => {
    const el = promptRef.current;
    if (!el || !mention) return;
    const text = String(values.prompt ?? "");
    const caret = el.selectionStart ?? text.length;
    const before = text.slice(0, mention.start);
    const next = `${before}${tag} ${text.slice(caret).replace(/^\s*/, "")}`;
    setValue("prompt", next.slice(0, promptField?.maxLength ?? next.length));
    onEdit();
    setMention(null);
    const pos = before.length + tag.length + 1;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const pick = (item: RefMenuItem) => {
    if (item.tag) return insert(item.tag);
    const field = roomFor(item.kind);
    if (!item.url || !field || !model) return;
    const cur = values[field.name];
    const nextVal = field.kind.endsWith("s") ? [...(Array.isArray(cur) ? cur : []), item.url] : item.url;
    const tag = refSlots(model.fields, { ...values, [field.name]: nextVal }).find((sl) => sl.url === item.url)?.tag;
    setValue(field.name, nextVal);
    if (tag) insert(tag);
  };

  /** Keyboard handling while the picker is open; true when the key was used. */
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open) return false;
    if (e.key === "Escape") {
      e.preventDefault();
      setMention(null);
      return true;
    }
    if (!items.length) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
      return true;
    }
    if ((e.key === "Enter" || e.key === "Tab") && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      pick(items[active]!);
      return true;
    }
    return false;
  };

  return {
    slotTags,
    missing,
    menu: { open, items, active, empty, setActive: setIndex, pick },
    detect,
    close: () => setMention(null),
    isOpen: () => !!mention,
    onKeyDown,
  };
}

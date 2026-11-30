"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, BookmarkSimple, FileArrowUp, CaretDown, LockSimple, CircleNotch, SlidersHorizontal, Sparkle, SquaresFour, UserFocus, WarningCircle } from "@phosphor-icons/react";
import type { Category } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { usd } from "@/lib/format";
import { Button, EmptyState, Notice, Textarea } from "@/components/ui";
import { Dialog } from "@/components/dialog";
import { Viewer } from "@/components/library/viewer";
import { carryValues, defaultValues, FieldInput, settingsSummary } from "./fields";
import { JobCard } from "./job-card";
import { DropRegistry, frameRank, mediaOfKind, planDrop, type DropTarget } from "./drop-routing";
import { uploadFile } from "./upload";
import { RefMenu, type RefMenuItem } from "./ref-menu";
import { missingTags, refSlots, type RefKind } from "@/lib/prompt-refs";
import { CategoryTabs, ModelList } from "./model-picker";
import { SettingsPanel } from "./settings-panel";
import { PresetMenu } from "./preset-menu";
import { CollectionPicker } from "@/components/collections/collection-picker";
import type { ClientPreset } from "@/lib/presets/repo";
import { fillTemplate, templateVariables } from "@/lib/presets/core";
import { ModelMark } from "./model-mark";
import { isActive, type BlockReason, type CharacterOption, type ClientGeneration, type KeyOptions, type PublicModel, type Values } from "./types";

type Estimate =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ok"; usd: number | null; costUnknown: boolean; remainingUsd: number | null }
  | { state: "blocked"; reason: BlockReason; usd: number | null; overridable: boolean }
  | { state: "error"; message: string };

type Props = {
  models: PublicModel[];
  characters: CharacterOption[];
  initialFeed: ClientGeneration[];
  keys: KeyOptions;
  maxUploadMb: number;
  remainingUsd: number | null;
  initial?: { slug: string; values: Values };
  setupHint?: string | null;
  presets: ClientPreset[];
  isAdmin: boolean;
  initialPresetId?: string;
  openPresetSave?: boolean;
};

/** Values a preset starts with; a template without fill-ins becomes the prompt. */
function presetValues(p: ClientPreset, fields: PublicModel["fields"]): Values {
  const base: Values = { ...p.params };
  if (p.promptTemplate) base.prompt = templateVariables(p.promptTemplate).length ? fillTemplate(p.promptTemplate, {}) : p.promptTemplate;
  return carryValues(fields, base);
}

export function Studio({ models, characters, initialFeed, keys, maxUploadMb, remainingUsd, initial, setupHint, presets, isAdmin, initialPresetId, openPresetSave }: Props) {
  const reduce = useReducedMotion();
  const bySlug = useMemo(() => new Map(models.map((m) => [m.slug, m])), [models]);
  const startPreset = initialPresetId ? presets.find((p) => p.id === initialPresetId && bySlug.has(p.modelSlug)) : undefined;
  const firstSlug = startPreset ? startPreset.modelSlug : initial?.slug && bySlug.has(initial.slug) ? initial.slug : (models.find((m) => m.featured && m.category === "image") ?? models[0])?.slug;
  const [slug, setSlug] = useState<string | undefined>(firstSlug);
  const model = slug ? bySlug.get(slug) : undefined;
  const [category, setCategory] = useState<Category>((model?.category as Category) ?? "image");
  const [values, setValues] = useState<Values>(() => (model ? (startPreset ? presetValues(startPreset, model.fields) : initial?.slug === model.slug ? carryValues(model.fields, initial.values) : defaultValues(model.fields)) : {}));
  const [presetId, setPresetId] = useState<string | null>(startPreset?.id ?? null);
  const [presetVars, setPresetVars] = useState<Record<string, string>>({});
  const [promptDetached, setPromptDetached] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  // Opened after mount (from ?savePreset=1) so server and client render the same markup.
  useEffect(() => {
    if (!openPresetSave) return;
    const t = setTimeout(() => setPresetMenuOpen(true), 0);
    return () => clearTimeout(t);
  }, [openPresetSave]);
  const [keySource, setKeySource] = useState<"org" | "personal">(keys.org ? "org" : "personal");
  const [feed, setFeed] = useState<ClientGeneration[]>(initialFeed);
  const [estimate, setEstimate] = useState<Estimate>({ state: "idle" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ reason: BlockReason; usd: number | null; overridable: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewing, setViewing] = useState<ClientGeneration | null>(null);
  const [collecting, setCollecting] = useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");
  const [overrideState, setOverrideState] = useState<"idle" | "busy" | "sent" | string>("idle");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const counts = useMemo(() => models.reduce<Record<string, number>>((a, m) => ((a[m.category] = (a[m.category] ?? 0) + 1), a), {}), [models]);
  const showKeySelector = keys.org && keys.personal && keys.personalAllowed;
  const mainFields = model?.fields.filter((f) => f.group === "main" && f.kind !== "prompt") ?? [];
  const promptField = model?.fields.find((f) => f.kind === "prompt");
  const settingFields = model?.fields.filter((f) => f.group === "settings") ?? [];
  const advancedFields = model?.fields.filter((f) => f.group === "advanced") ?? [];
  const activePreset = presetId ? presets.find((p) => p.id === presetId) : undefined;
  const locked = useMemo(() => new Set(activePreset?.lockedFields ?? []), [activePreset]);
  const templateVars = activePreset && !promptDetached ? templateVariables(activePreset.promptTemplate) : [];
  const lockedPrompt = !!activePreset && locked.has("prompt");

  /* ---------------- Drag and drop (and paste) reference media ---------------- */
  // Every media field the model takes, composer fields first, then the settings panel.
  const dropFields = (model?.fields ?? [])
    .filter((f) => mediaOfKind(f.kind) && !locked.has(f.name))
    .sort((a, b) => ["main", "settings", "advanced"].indexOf(a.group) - ["main", "settings", "advanced"].indexOf(b.group) || frameRank(a.name) - frameRank(b.name));
  const dropTargets = useRef(new Map<string, DropTarget>());
  const dropRegistry = useMemo(
    () => ({
      register: (id: string, t: DropTarget) => {
        dropTargets.current.set(id, t);
        return () => {
          if (dropTargets.current.get(id) === t) dropTargets.current.delete(id);
        };
      },
    }),
    [],
  );
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [dropNote, setDropNote] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [bgUploads, setBgUploads] = useState(0);
  useEffect(() => {
    if (!dropNote || dropNote.tone === "info") return;
    const t = setTimeout(() => setDropNote(null), 7000);
    return () => clearTimeout(t);
  }, [dropNote]);
  // A file dropped just outside the composer shouldn't navigate away from the studio.
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  const addReferenceFiles = (files: File[]) => {
    if (!model || !files.length) return;
    const used = Object.fromEntries(dropFields.map((f) => {
      const v = values[f.name];
      return [f.name, Array.isArray(v) ? v.length : v ? 1 : 0];
    }));
    const plan = planDrop(files, dropFields.map((f) => ({ name: f.name, label: f.label, kind: f.kind, maxItems: f.maxItems })), used, model.family);
    if (plan.problems.length) setDropNote({ tone: "error", text: plan.problems.join(" ") });
    else setDropNote(null);
    for (const { field, files: list } of plan.assign) {
      const onScreen = dropTargets.current.get(`f-${field.name}`);
      if (onScreen) {
        void onScreen.add(list);
        continue;
      }
      // The field lives in the closed settings panel: upload here and fill it in.
      const multiple = field.kind.endsWith("s");
      setBgUploads((n) => n + list.length);
      setDropNote({ tone: "info", text: `Uploading to ${field.label}…` });
      void Promise.allSettled(list.map((f) => uploadFile(f, { maxMb: maxUploadMb, keySource }))).then((results) => {
        setBgUploads((n) => n - list.length);
        const urls = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.publicUrl] : []));
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (urls.length) {
          setValues((prev) => {
            const cur = prev[field.name];
            const limit = multiple ? (field.maxItems ?? 10) : 1;
            return { ...prev, [field.name]: multiple ? [...(Array.isArray(cur) ? cur : []), ...urls].slice(0, limit) : urls[0] };
          });
        }
        setDropNote(failed ? { tone: "error", text: failed.reason instanceof Error ? failed.reason.message : "Upload failed." } : { tone: "info", text: `Added to ${field.label} in Settings.` });
      });
    }
  };
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  /* ---------------- @-tags: reference attached media in the prompt ---------------- */
  const slots = model ? refSlots(model.fields, values) : [];
  const slotTags = new Map<string, string[]>();
  for (const sl of slots) slotTags.set(sl.field, [...(slotTags.get(sl.field) ?? []), sl.tag]);
  const missingRefTags = model ? missingTags([String(values.prompt ?? "")], slots) : [];
  const [mention, setMention] = useState<{ start: number; query: string; at: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const detectMention = (el: HTMLTextAreaElement) => {
    if (lockedPrompt) return setMention(null);
    const caret = el.selectionStart ?? 0;
    const m = /(^|\s)@([a-z0-9]{0,12})$/i.exec(el.value.slice(0, caret));
    setMention(m ? { start: caret - m[2]!.length - 1, query: m[2]!.toLowerCase(), at: Date.now() } : null);
    setMentionIndex(0);
  };

  const roomFor = (kind: RefKind, vals: Values) =>
    dropFields.find((f) => {
      if (mediaOfKind(f.kind) !== kind) return false;
      const v = vals[f.name];
      const n = Array.isArray(v) ? v.length : v ? 1 : 0;
      return n < (f.kind.endsWith("s") ? (f.maxItems ?? 10) : 1);
    });

  const mentionItems: RefMenuItem[] = (() => {
    if (!mention || !model) return [];
    const q = mention.query;
    const attached: RefMenuItem[] = slots
      .filter((sl) => !q || sl.tag.slice(1).startsWith(q) || sl.label.toLowerCase().includes(q) || sl.kind.startsWith(q))
      .map((sl) => ({ key: `a-${sl.tag}`, section: "attached", kind: sl.kind, tag: sl.tag, title: sl.label, sub: sl.kind === "image" ? "Attached image" : sl.kind === "video" ? "Attached video" : "Attached audio", thumb: sl.url }));
    const taken = new Set(slots.map((sl) => sl.url));
    const recent: RefMenuItem[] = [];
    for (const g of feed) {
      if (recent.length >= 6) break;
      if (g.status !== "completed" || (!g.mirrored && g.expiresAt && new Date(g.expiresAt).getTime() < mention.at)) continue;
      const o = g.outputs.find((x) => x.kind === "image" || x.kind === "video");
      if (!o || taken.has(o.url)) continue;
      const kind = o.kind as RefKind;
      if (!roomFor(kind, values)) continue;
      const hay = `${kind} ${g.prompt ?? ""} ${g.modelName}`.toLowerCase();
      if (q && !hay.includes(q)) continue;
      recent.push({ key: `r-${g.id}`, section: "recent", kind, title: g.prompt?.slice(0, 80) || g.modelName, sub: `${g.modelName.split(" · ")[0]} · adds to ${roomFor(kind, values)!.label}`, thumb: o.displayUrl, url: o.url });
    }
    return [...attached, ...recent];
  })();
  const mentionOpen = !!mention && !!model && !!promptField;

  const insertTag = (tag: string) => {
    const el = promptRef.current;
    if (!el || !mention) return;
    const text = String(values.prompt ?? "");
    const caret = el.selectionStart ?? text.length;
    const before = text.slice(0, mention.start);
    const after = text.slice(caret).replace(/^\s*/, "");
    const next = `${before}${tag} ${after}`;
    setValue("prompt", next.slice(0, promptField?.maxLength ?? next.length));
    if (templateVars.length) setPromptDetached(true);
    setMention(null);
    const pos = before.length + tag.length + 1;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const pickMention = (item: RefMenuItem) => {
    if (item.tag) return insertTag(item.tag);
    // A recent result: attach it to the next free slot of its type, then tag it.
    const url = item.url;
    const field = roomFor(item.kind, values);
    if (!url || !field || !model) return;
    const cur = values[field.name];
    const nextVal = field.kind.endsWith("s") ? [...(Array.isArray(cur) ? cur : []), url] : url;
    const tag = refSlots(model.fields, { ...values, [field.name]: nextVal }).find((sl) => sl.url === url)?.tag;
    setValue(field.name, nextVal);
    if (tag) insertTag(tag);
  };
  const dropHint = dropFields.length
    ? `Adds to ${[...new Set(dropFields.map((f) => f.label))].slice(0, 3).join(", ")}`
    : `${model?.family ?? "This model"} doesn't take reference media`;
  const missingVars = templateVars.filter((v) => !presetVars[v]?.trim());
  const modelNames = useMemo(() => new Map(models.map((m) => [m.slug, m.name])), [models]);

  const applyPreset = (p: ClientPreset) => {
    const m = bySlug.get(p.modelSlug);
    if (!m) {
      setSubmitError(`The ${p.name} preset uses a model you can't access.`);
      return;
    }
    setSlug(m.slug);
    setCategory(m.category as Category);
    setValues(presetValues(p, m.fields));
    setPresetId(p.id);
    setPresetVars({});
    setPromptDetached(false);
    setFieldErrors({});
    setBlocked(null);
    setSubmitError(null);
    setPresetMenuOpen(false);
  };
  const clearPreset = () => {
    setPresetId(null);
    setPresetVars({});
    setPromptDetached(false);
    setPresetMenuOpen(false);
  };
  const setVar = (name: string, v: string) => {
    const next = { ...presetVars, [name]: v };
    setPresetVars(next);
    if (activePreset?.promptTemplate) setValues((prev) => ({ ...prev, prompt: fillTemplate(activePreset.promptTemplate!, next) }));
  };
  const presetBody = activePreset ? { presetId: activePreset.id, presetVars } : {};

  const selectModel = (s: string) => {
    const next = bySlug.get(s);
    if (!next) return;
    if (activePreset && activePreset.modelSlug !== s) clearPreset();
    setSlug(s);
    setValues((v) => carryValues(next.fields, v));
    setFieldErrors({});
    setBlocked(null);
    setSubmitError(null);
    setPickerOpen(false);
  };

  const closeSettings = useCallback(() => setExpanded(false), []);
  const resetSettings = () => {
    if (!model) return;
    const defaults = defaultValues(model.fields);
    setValues((prev) => {
      const next: Values = {};
      for (const f of model.fields) {
        if ((f.group === "main" || locked.has(f.name)) && prev[f.name] !== undefined) next[f.name] = prev[f.name];
        else if (defaults[f.name] !== undefined) next[f.name] = defaults[f.name];
      }
      return next;
    });
    setFieldErrors({});
  };

  const setValue = (name: string, v: unknown) => {
    if (locked.has(name)) return;
    setValues((prev) => {
      const next = { ...prev };
      if (v === undefined) delete next[name];
      else next[name] = v;
      return next;
    });
    setFieldErrors((e) => {
      if (!e[name]) return e;
      const n = { ...e };
      delete n[name];
      return n;
    });
  };

  // Live cost estimate, refreshed as settings change.
  const estimateReady =
    !!model &&
    !(promptField?.required && !String(values.prompt ?? "").trim()) &&
    !model.fields.some((f) => f.required && f.kind !== "prompt" && (values[f.name] === undefined || (Array.isArray(values[f.name]) && !(values[f.name] as unknown[]).length)));
  useEffect(() => {
    if (!model || !estimateReady) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setEstimate({ state: "loading" });
      try {
        const res = await fetch("/api/estimate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelSlug: model.slug, params: values, keySource, ...presetBody }), signal: ctrl.signal });
        const data = await res.json();
        if (data.ok) setEstimate({ state: "ok", usd: data.estimateUsd, costUnknown: data.costUnknown, remainingUsd: data.remainingUsd });
        else if (data.blocked) setEstimate({ state: "blocked", reason: data.blocked, usd: data.estimateUsd, overridable: data.overridable });
        else setEstimate({ state: "error", message: data.error ?? "Couldn't estimate" });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setEstimate({ state: "error", message: "Couldn't reach the server" });
      }
    }, 650);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, values, keySource, estimateReady, presetId, presetVars]);
  const shownEstimate: Estimate = estimateReady ? estimate : { state: "idle" };

  // Poll active jobs while the tab is visible.
  const activeIds = feed.filter((g) => isActive(g.status)).map((g) => g.id).join(",");
  useEffect(() => {
    if (!activeIds) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/generations?ids=${activeIds}`, { cache: "no-store" });
        if (!res.ok) return;
        const { generations } = (await res.json()) as { generations: ClientGeneration[] };
        if (stop) return;
        const map = new Map(generations.map((g) => [g.id, g]));
        setFeed((f) => f.map((g) => map.get(g.id) ?? g));
      } catch {
        // offline; try again next tick
      }
    };
    const t = setInterval(tick, 3500);
    void tick();
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [activeIds]);

  const generate = async () => {
    if (!model) return;
    setSubmitting(true);
    setSubmitError(null);
    setBlocked(null);
    setOverrideState("idle");
    try {
      const res = await fetch("/api/generations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelSlug: model.slug, params: values, keySource, ...presetBody }) });
      const data = await res.json();
      if (res.status === 409 && data.blocked) {
        setBlocked({ reason: data.blocked, usd: data.estimateUsd, overridable: data.overridable });
      } else if (data.generation) {
        setFeed((f) => [data.generation, ...f.filter((g) => g.id !== data.generation.id)]);
        if (data.generation.status === "error") setSubmitError(data.generation.error);
        setExpanded(false);
      } else {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        if (data.fieldErrors && Object.keys(data.fieldErrors).some((k) => model.fields.find((f) => f.name === k)?.group !== "main")) setExpanded(true);
        setSubmitError(data.error ?? "Something went wrong.");
      }
    } catch {
      setSubmitError("Couldn't reach the server. Check your connection.");
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = async (g: ClientGeneration) => {
    const res = await fetch(`/api/generations/${g.id}/cancel`, { method: "POST" });
    const data = await res.json();
    if (data.generation) setFeed((f) => f.map((x) => (x.id === g.id ? data.generation : x)));
    if (!data.ok && data.error) setSubmitError(data.error);
  };

  const remix = useCallback(
    (g: ClientGeneration) => {
      const m = bySlug.get(g.modelSlug);
      setViewing(null);
      if (!m) {
        setSubmitError(`${g.modelName} is no longer available to you.`);
        return;
      }
      setSlug(m.slug);
      setCategory(m.category as Category);
      setPresetId(null);
      setValues(carryValues(m.fields, g.params));
      setFieldErrors({});
      setBlocked(null);
      setTimeout(() => promptRef.current?.focus(), 50);
    },
    [bySlug],
  );

  const favorite = async (g: ClientGeneration) => {
    const res = await fetch(`/api/generations/${g.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ favorite: !g.favorite }) });
    const data = await res.json();
    if (data.generation) {
      setFeed((f) => f.map((x) => (x.id === g.id ? data.generation : x)));
      setViewing((v) => (v?.id === g.id ? data.generation : v));
    }
  };

  const requestOverride = async () => {
    if (!model) return;
    setOverrideState("busy");
    const res = await fetch("/api/overrides", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelSlug: model.slug, params: values, keySource, ...presetBody, note: overrideNote || undefined }) });
    const data = await res.json();
    setOverrideState(res.ok ? "sent" : (data.error ?? "Could not send the request."));
    if (res.ok) setOverrideOpen(false);
  };

  if (!models.length) {
    return (
      <main className="px-4 py-10 lg:px-10">
        <EmptyState icon={<SquaresFour size={28} />} title="No models available to you" body="An admin hasn't enabled any models for your account yet. Ask them to check Admin → Models and your restrictions." action={<Link className="text-accent-text underline" href="/docs">Read how restrictions work</Link>} />
      </main>
    );
  }

  const blockedNow = blocked ?? (shownEstimate.state === "blocked" ? { reason: shownEstimate.reason, usd: shownEstimate.usd, overridable: shownEstimate.overridable } : null);
  const summary = model ? settingsSummary(model.fields, values) : "";
  const canGenerate = !!model && !submitting && !(promptField?.required && !String(values.prompt ?? "").trim()) && !(lockedPrompt && missingVars.length > 0) && missingRefTags.length === 0;

  const characterField = mainFields.find((f) => f.kind === "character");
  const mediaFields = mainFields.filter((f) => f.kind !== "character").sort((a, b) => frameRank(a.name) - frameRank(b.name));

  return (
    <div className="flex min-h-[calc(100dvh-57px-var(--demo-h,0px))] lg:h-[calc(100dvh-var(--demo-h,0px))] lg:min-h-0">
      {/* Model panel (desktop) */}
      <aside className="hidden w-[288px] shrink-0 flex-col border-r border-border px-4 pt-5 lg:flex" aria-label="Models">
        <div className="mb-4 flex items-baseline justify-between px-1">
          <h1 className="text-[17px] font-semibold tracking-tight">Studio</h1>
          <span className="mono text-[12px] text-fg-subtle">{models.length} models</span>
        </div>
        <div className="mb-3">
          <CategoryTabs value={category} onChange={setCategory} counts={counts} />
        </div>
        <ModelList models={models} category={category} selected={slug ?? ""} onSelect={selectModel} />
      </aside>

      {/* Canvas */}
      <section className="relative flex min-w-0 flex-1 flex-col" aria-label="Canvas">
        <div className="fade-top flex-1 overflow-y-auto px-3 pt-4 pb-[340px] sm:px-6 lg:pt-6 lg:pb-[260px]">
          {setupHint && <div className="mx-auto mb-4 max-w-[880px]"><Notice tone="warn" title="Almost ready">{setupHint}</Notice></div>}
          {feed.length === 0 ? (
            <div className="mx-auto max-w-md pt-16">
              <EmptyState icon={<Sparkle size={28} />} title="Nothing generated yet" body="Pick a model, describe what you want and press Generate. Results land here and in your Library." />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">
              <AnimatePresence initial={false}>
                {feed.map((g) => (
                  <JobCard key={g.id} g={g} onRemix={remix} onCancel={cancel} onOpen={setViewing} onFavorite={favorite} onCollect={(x) => setCollecting(x.id)} tile />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Cards dissolve into the background behind the composer. */}
        <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-72 bg-gradient-to-t from-bg via-bg/85 to-transparent lg:absolute lg:h-56" />

        {/* Composer: docked on desktop, a bottom sheet above the tab bar on phones */}
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-30 px-2 pb-2 lg:absolute lg:bottom-0 lg:px-6 lg:pb-6">
          <DropRegistry.Provider value={dropRegistry}>
          <motion.form
            layout={!reduce}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (canGenerate) void generate();
            }}
            className={cn("composer pointer-events-auto mx-auto max-w-[880px]", dragging && (dropFields.length ? "composer-drop" : "composer-drop-none"))}
            aria-label="Composer"
            onDragEnter={(e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              dragDepth.current++;
              setDragging(true);
            }}
            onDragOver={(e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = dropFields.length ? "copy" : "none";
            }}
            onDragLeave={(e) => {
              if (!hasFiles(e)) return;
              dragDepth.current = Math.max(0, dragDepth.current - 1);
              if (dragDepth.current === 0) setDragging(false);
            }}
            onDrop={(e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              dragDepth.current = 0;
              setDragging(false);
              addReferenceFiles([...e.dataTransfer.files]);
            }}
          >
            {mentionOpen && (
              <RefMenu
                items={mentionItems}
                active={Math.min(mentionIndex, Math.max(0, mentionItems.length - 1))}
                onPick={pickMention}
                onHover={setMentionIndex}
                empty={dropFields.length || slots.length ? (mention?.query ? `Nothing matches @${mention.query}.` : "Add an image or video first, or drop one on the prompt.") : `${model?.family ?? "This model"} doesn't take reference media.`}
              />
            )}
            <AnimatePresence>
              {dragging && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                  className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-[16px] bg-bg-elevated/85 backdrop-blur-sm"
                >
                  <div className="flex flex-col items-center gap-2 px-6 text-center">
                    <span className={cn("grid h-11 w-11 place-items-center rounded-full", dropFields.length ? "bg-accent-soft text-accent-text" : "bg-surface-2 text-fg-subtle")}>
                      <FileArrowUp size={22} aria-hidden />
                    </span>
                    <p className="text-[15px] font-semibold">{dropFields.length ? "Drop to add as reference" : "Can't use files here"}</p>
                    <p className="max-w-sm text-[13px] text-fg-muted">{dropHint}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <PresetMenu
              open={presetMenuOpen}
              onClose={() => setPresetMenuOpen(false)}
              anchorId="preset-chip"
              presets={presets}
              activeId={presetId}
              onPick={applyPreset}
              onClear={clearPreset}
              isAdmin={isAdmin}
              modelNames={modelNames}
              current={model ? { modelSlug: model.slug, params: Object.fromEntries(Object.entries(values).filter(([k]) => k !== "prompt")), prompt: activePreset?.promptTemplate && !promptDetached ? activePreset.promptTemplate : (values.prompt as string | undefined) } : null}
              startSaving={openPresetSave && isAdmin}
            />

            {model && (
              <SettingsPanel
                locked={locked}
                open={expanded}
                onClose={closeSettings}
                anchorId="settings-chip"
                modelName={model.name}
                settingFields={settingFields}
                advancedFields={advancedFields}
                notes={model.notes}
                values={values}
                setValue={setValue}
                errors={fieldErrors}
                onReset={resetSettings}
                characters={characters}
                maxMb={maxUploadMb}
                keySource={keySource}
                modelSlug={model.slug}
              />
            )}

            {(submitError || blockedNow) && (
              <div className="px-3 pt-3 sm:px-4">
                {blockedNow ? (
                  <Notice
                    tone="warn"
                    title={blockedNow.reason.rule === "monthly_budget" ? "Budget limit reached" : "Blocked by a restriction"}
                    action={
                      blockedNow.overridable && blocked ? (
                        overrideState === "sent" ? <span className="text-sm text-ok">Request sent to admins</span> : <Button size="sm" variant="primary" onClick={() => setOverrideOpen(true)}>Request override</Button>
                      ) : undefined
                    }
                  >
                    {blockedNow.reason.message}
                  </Notice>
                ) : (
                  <Notice tone="danger">{submitError}</Notice>
                )}
              </div>
            )}

            {model && mediaFields.length > 0 && (
              <div className="scrollbar-none flex gap-3 overflow-x-auto px-4 pt-4 sm:px-5">
                {mediaFields.map((f) => (
                  <div key={f.name} className={cn("relative shrink-0", locked.has(f.name) && "pointer-events-none opacity-60")} aria-disabled={locked.has(f.name) || undefined}>
                    {locked.has(f.name) && <LockSimple size={12} className="absolute top-0 right-0 text-accent-text" aria-label="Locked by preset" />}
                    <FieldInput field={f} value={values[f.name]} onChange={(v) => setValue(f.name, v)} error={fieldErrors[f.name]} characters={characters} maxMb={maxUploadMb} keySource={keySource} modelSlug={model.slug} compact tags={slotTags.get(f.name)} />
                  </div>
                ))}
              </div>
            )}

            {model && promptField && templateVars.length > 0 && (
              <div className="grid gap-2 px-4 pt-4 sm:grid-cols-2 sm:px-5">
                {templateVars.map((v) => (
                  <label key={v} className="block">
                    <span className="mb-1 block text-[12px] font-medium text-fg-muted">{v}</span>
                    <input value={presetVars[v] ?? ""} onChange={(e) => setVar(v, e.target.value)} maxLength={500} className="h-9 w-full rounded-[10px] bg-surface-2/80 px-3 text-sm text-fg placeholder:text-fg-subtle focus:bg-surface-3 focus:outline-none" placeholder={`Enter ${v}`} />
                  </label>
                ))}
              </div>
            )}

            {model && promptField && (
              <div className="px-4 pt-3 sm:px-5 sm:pt-4">
                <label htmlFor="prompt" className="sr-only">Prompt</label>
                <textarea
                  ref={promptRef}
                  id="prompt"
                  rows={2}
                  maxLength={promptField.maxLength}
                  placeholder={`${model.outputType === "video" ? "Describe the shot, the motion and the mood" : "Describe what you want to see"}${dropFields.length ? ". Type @ to reference media" : ""}`}
                  value={(values.prompt as string) ?? ""}
                  readOnly={lockedPrompt}
                  onChange={(e) => {
                    if (lockedPrompt) return;
                    if (templateVars.length) setPromptDetached(true);
                    setValue("prompt", e.target.value);
                    detectMention(e.target);
                  }}
                  onSelect={(e) => mention && detectMention(e.currentTarget)}
                  onBlur={() => setMention(null)}
                  role="combobox"
                  aria-expanded={mentionOpen}
                  aria-controls={mentionOpen ? "ref-menu" : undefined}
                  aria-autocomplete="list"
                  aria-activedescendant={mentionOpen && mentionItems.length ? `ref-opt-${Math.min(mentionIndex, mentionItems.length - 1)}` : undefined}
                  onPaste={(e) => {
                    const files = [...e.clipboardData.files];
                    if (!files.length) return;
                    e.preventDefault();
                    addReferenceFiles(files);
                  }}
                  onKeyDown={(e) => {
                    if (mentionOpen) {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setMention(null);
                        return;
                      }
                      if (mentionItems.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                        e.preventDefault();
                        setMentionIndex((i) => (i + (e.key === "ArrowDown" ? 1 : mentionItems.length - 1)) % mentionItems.length);
                        return;
                      }
                      if (mentionItems.length && (e.key === "Enter" || e.key === "Tab") && !e.metaKey && !e.ctrlKey) {
                        e.preventDefault();
                        pickMention(mentionItems[Math.min(mentionIndex, mentionItems.length - 1)]!);
                        return;
                      }
                    }
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canGenerate) {
                      e.preventDefault();
                      void generate();
                    }
                  }}
                  aria-invalid={!!fieldErrors.prompt}
                  aria-describedby="cost-line"
                  className={cn("prompt-input", lockedPrompt && "text-fg-muted")}
                />
                {lockedPrompt && <p className="flex items-center gap-1.5 pb-1 text-[12px] text-fg-subtle"><LockSimple size={12} aria-hidden /> The prompt comes from the {activePreset!.name} preset. Fill in the fields above.</p>}
                {fieldErrors.prompt && <p role="alert" className="pb-1 text-[13px] text-danger">{fieldErrors.prompt}</p>}
                {missingRefTags.length > 0 && (
                  <p role="alert" className="pb-1 text-[13px] text-warn">
                    {missingRefTags.join(", ")} {missingRefTags.length === 1 ? "isn't" : "aren't"} attached. Add the media or remove the tag.
                  </p>
                )}
                {dropNote && (
                  <p role={dropNote.tone === "error" ? "alert" : "status"} className={cn("flex items-center gap-1.5 pb-1 text-[13px]", dropNote.tone === "error" ? "text-danger" : "text-fg-subtle")}>
                    {bgUploads > 0 && <CircleNotch size={13} className="animate-spin" aria-hidden />}
                    {dropNote.text}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-2.5 sm:px-3 sm:pb-3">
              <div className="fade-x scrollbar-none flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-6">
              {(presets.length > 0 || isAdmin) && (
                <button id="preset-chip" type="button" onClick={() => { setPresetMenuOpen((x) => !x); setExpanded(false); }} aria-expanded={presetMenuOpen} className={cn("chip shrink-0", (presetMenuOpen || activePreset) && "chip-on")}>
                  <BookmarkSimple size={16} weight={activePreset ? "fill" : "regular"} className={cn("shrink-0", activePreset && "text-accent-text")} aria-hidden />
                  <span className="max-w-[160px] truncate">{activePreset ? activePreset.name : "Presets"}</span>
                </button>
              )}
              {model && (
                <button type="button" onClick={() => setPickerOpen(true)} className="chip shrink-0" aria-label={`Model: ${model.name}. Change model`}>
                  <ModelMark m={model} size={16} />
                  <span className="max-w-[180px] truncate">{model.family}</span>
                  <CaretDown size={12} className="shrink-0 text-fg-subtle" aria-hidden />
                </button>
              )}
              {(settingFields.length > 0 || advancedFields.length > 0) && (
                <button id="settings-chip" type="button" onClick={() => { setExpanded((x) => !x); setPresetMenuOpen(false); }} aria-expanded={expanded} aria-controls="composer-settings" className={cn("chip shrink-0", expanded && "chip-on")}>
                  <SlidersHorizontal size={16} className="shrink-0" aria-hidden />
                  <span className="mono hidden max-w-[200px] truncate sm:inline">{summary || "Settings"}</span>
                  <span className="sm:hidden">Settings</span>
                </button>
              )}
              {characterField && (
                <label className="chip relative shrink-0">
                  <UserFocus size={16} className="shrink-0" aria-hidden />
                  <span className="sr-only">Character</span>
                  <select
                    value={(values[characterField.name] as string) ?? ""}
                    onChange={(e) => setValue(characterField.name, e.target.value || undefined)}
                    className="max-w-[140px] cursor-pointer appearance-none truncate bg-transparent pr-1 outline-none"
                  >
                    <option value="">No character</option>
                    {characters
                      .filter((c) => c.modelVersion === (/soul-cinema/.test(model!.slug) ? "cinema" : /soul-2/.test(model!.slug) ? "v2" : "v1"))
                      .map((c) => (
                        <option key={c.id} value={c.referenceId}>{c.name}</option>
                      ))}
                  </select>
                </label>
              )}
              {showKeySelector && (
                <div role="radiogroup" aria-label="Key" className="flex h-9 items-center rounded-full bg-surface-2/70 p-0.5 text-[12px]">
                  {(["org", "personal"] as const).map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={keySource === k} onClick={() => setKeySource(k)} className={cn("h-8 rounded-full px-2.5 transition-colors", keySource === k ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}>
                      {k === "org" ? "Org key" : "My key"}
                    </button>
                  ))}
                </div>
              )}

              </div>
              <p id="cost-line" className="flex shrink-0 items-center gap-2 px-1.5 text-[13px] text-fg-muted" aria-live="polite">
                {shownEstimate.state === "loading" && <span className="mono text-fg-subtle">Estimating</span>}
                {shownEstimate.state === "ok" && (
                  <>
                    <span className="mono text-fg">{shownEstimate.costUnknown ? "Cost unknown" : `≈ ${usd(shownEstimate.usd, { precise: true })}`}</span>
                    {shownEstimate.remainingUsd !== null && <span className="mono hidden text-fg-subtle md:inline">{usd(Math.max(0, shownEstimate.remainingUsd))} left</span>}
                  </>
                )}
                {shownEstimate.state === "idle" && remainingUsd !== null && <span className="mono hidden text-fg-subtle md:inline">{usd(Math.max(0, remainingUsd))} left this month</span>}
                {shownEstimate.state === "blocked" && <span className="inline-flex items-center gap-1 text-warn"><WarningCircle size={14} aria-hidden />Over budget</span>}
                {shownEstimate.state === "error" && <span className="hidden max-w-[220px] truncate text-warn sm:inline" title={shownEstimate.message}>{shownEstimate.message}</span>}
              </p>
              <button type="submit" disabled={!canGenerate} className="generate-btn" aria-label={submitting ? "Sending" : "Generate"}>
                {submitting ? <CircleNotch size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={18} weight="bold" aria-hidden />}
                <span className="hidden sm:inline">{submitting ? "Sending" : "Generate"}</span>
              </button>
            </div>
          </motion.form>
          </DropRegistry.Provider>
        </div>
      </section>

      {/* Model picker sheet (phones and tablets) */}
      <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} title="Choose a model" size="lg">
        <div className="mb-3">
          <CategoryTabs value={category} onChange={setCategory} counts={counts} />
        </div>
        <div className="h-[55dvh]">
          <ModelList models={models} category={category} selected={slug ?? ""} onSelect={selectModel} />
        </div>
      </Dialog>

      <Dialog open={overrideOpen} onClose={() => setOverrideOpen(false)} title="Request a budget override">
        {blocked && (
          <div className="space-y-4">
            <p className="text-[15px] text-fg-muted">{blocked.reason.message}</p>
            <p className="text-[15px]">
              An admin can approve this one job (<span className="mono">{usd(blocked.usd, { precise: true })}</span>), and it will start automatically. Requests expire after 24 hours.
            </p>
            <div>
              <label htmlFor="override-note" className="mb-1.5 block text-sm font-medium">Note for admins <span className="font-normal text-fg-subtle">optional</span></label>
              <Textarea id="override-note" maxLength={500} value={overrideNote} onChange={(e) => setOverrideNote(e.target.value)} placeholder="Why this job matters" />
            </div>
            {overrideState !== "idle" && overrideState !== "busy" && overrideState !== "sent" && <Notice tone="danger">{overrideState}</Notice>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOverrideOpen(false)}>Cancel</Button>
              <Button variant="primary" onClick={requestOverride} disabled={overrideState === "busy"}>{overrideState === "busy" ? "Sending…" : "Send request"}</Button>
            </div>
          </div>
        )}
      </Dialog>

      <Viewer g={viewing} onClose={() => setViewing(null)} onRemix={remix} onFavorite={favorite} onCollect={(x) => { setViewing(null); setCollecting(x.id); }} />
      <CollectionPicker generationId={collecting} onClose={() => setCollecting(null)} />
    </div>
  );
}

"use client";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { RefKind } from "@/lib/prompt-refs";
import { CANVAS_REF_MIME, frameRank, mediaOfKind, parseRef, planDrop, planRefDrop, type DraggedRef, type DropTarget } from "./drop-routing";
import { uploadFile } from "./upload";
import type { PublicModel, Values } from "./types";

type Field = PublicModel["fields"][number];
export type DropNote = { tone: "info" | "error"; text: string };

const GROUP_ORDER = ["main", "settings", "advanced"];
const countOf = (v: unknown) => (Array.isArray(v) ? v.length : v ? 1 : 0);
const limitOf = (f: Field) => (f.kind.endsWith("s") ? (f.maxItems ?? 10) : 1);

/**
 * Drag and drop (and paste) of reference media onto the composer. Files go
 * to the model's media slots by type, in slot order. Slots on screen show
 * progress in place (they register through DropRegistry); slots in the
 * closed settings panel are uploaded here and filled in directly.
 */
export function useReferenceDrop({ model, values, setValues, locked, maxMb, keySource }: { model: PublicModel | undefined; values: Values; setValues: (fn: (prev: Values) => Values) => void; locked: Set<string>; maxMb: number; keySource: "org" | "personal" }) {
  // Every media slot the model takes, composer first, start frame before end frame.
  const dropFields = (model?.fields ?? [])
    .filter((f) => mediaOfKind(f.kind) && !locked.has(f.name))
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || frameRank(a.name) - frameRank(b.name));

  const targets = useRef(new Map<string, DropTarget>());
  const registry = useMemo(
    () => ({
      register: (id: string, t: DropTarget) => {
        targets.current.set(id, t);
        return () => {
          if (targets.current.get(id) === t) targets.current.delete(id);
        };
      },
    }),
    [],
  );

  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [note, setNote] = useState<DropNote | null>(null);
  const [bgUploads, setBgUploads] = useState(0);

  // Errors fade on their own; progress notes stay until replaced.
  useEffect(() => {
    if (!note || note.tone === "info") return;
    const t = setTimeout(() => setNote(null), 7000);
    return () => clearTimeout(t);
  }, [note]);

  // A file or canvas image dropped just outside the composer shouldn't navigate away.
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => {
      if (e.dataTransfer?.types.includes("Files") || e.dataTransfer?.types.includes(CANVAS_REF_MIME)) e.preventDefault();
    };
    const clear = () => {
      depth.current = 0;
      setDragging(false);
    };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    window.addEventListener("dragend", clear);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
      window.removeEventListener("dragend", clear);
    };
  }, []);

  /** The first slot of this media type with room left. */
  const roomFor = (kind: RefKind, vals: Values = values) => dropFields.find((f) => mediaOfKind(f.kind) === kind && countOf(vals[f.name]) < limitOf(f));

  const addFiles = (files: File[]) => {
    if (!model || !files.length) return;
    const used = Object.fromEntries(dropFields.map((f) => [f.name, countOf(values[f.name])]));
    const plan = planDrop(files, dropFields.map((f) => ({ name: f.name, label: f.label, kind: f.kind, maxItems: f.maxItems })), used, model.family);
    setNote(plan.problems.length ? { tone: "error", text: plan.problems.join(" ") } : null);
    for (const { field, files: list } of plan.assign) {
      const onScreen = targets.current.get(`f-${field.name}`);
      if (onScreen) {
        void onScreen.add(list);
        continue;
      }
      const spec = dropFields.find((f) => f.name === field.name)!;
      setBgUploads((n) => n + list.length);
      setNote({ tone: "info", text: `Uploading to ${field.label}…` });
      void Promise.allSettled(list.map((f) => uploadFile(f, { maxMb, keySource }))).then((results) => {
        setBgUploads((n) => n - list.length);
        const urls = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.publicUrl] : []));
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (urls.length) {
          setValues((prev) => {
            const cur = prev[field.name];
            return { ...prev, [field.name]: spec.kind.endsWith("s") ? [...(Array.isArray(cur) ? cur : []), ...urls].slice(0, limitOf(spec)) : urls[0] };
          });
        }
        setNote(failed ? { tone: "error", text: failed.reason instanceof Error ? failed.reason.message : "Upload failed." } : { tone: "info", text: `Added to ${field.label} in Settings.` });
      });
    }
  };

  const addRef = (ref: DraggedRef) => {
    if (!model) return;
    const plan = planRefDrop(
      ref,
      dropFields.map((f) => ({ name: f.name, label: f.label, kind: f.kind, maxItems: f.maxItems })),
      values,
      model.family,
    );
    if (plan.problem) {
      setNote({ tone: "error", text: plan.problem });
      return;
    }
    if (plan.duplicate) {
      setNote({ tone: "info", text: plan.duplicate });
      return;
    }
    if (!plan.field) return;
    const spec = dropFields.find((f) => f.name === plan.field!.name)!;
    setValues((prev) => {
      const cur = prev[spec.name];
      if (spec.kind.endsWith("s")) {
        const list = Array.isArray(cur) ? cur : [];
        if (list.includes(ref.url)) return prev;
        return { ...prev, [spec.name]: [...list, ref.url].slice(0, limitOf(spec)) };
      }
      return { ...prev, [spec.name]: ref.url };
    });
    const onScreen = targets.current.has(`f-${spec.name}`);
    setNote(onScreen ? null : { tone: "info", text: `Added to ${spec.label} in Settings.` });
  };

  const hasCanvasRef = (e: DragEvent) => e.dataTransfer.types.includes(CANVAS_REF_MIME);
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const isSupported = (e: DragEvent) => hasCanvasRef(e) || hasFiles(e);
  const composerProps = {
    onDragEnter: (e: DragEvent) => {
      if (!isSupported(e)) return;
      e.preventDefault();
      depth.current++;
      setDragging(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!isSupported(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = dropFields.length ? "copy" : "none";
    },
    onDragLeave: (e: DragEvent) => {
      if (!isSupported(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    },
    onDrop: (e: DragEvent) => {
      if (!isSupported(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      if (hasCanvasRef(e)) {
        const ref = parseRef(e.dataTransfer.getData(CANVAS_REF_MIME));
        if (ref) addRef(ref);
        return;
      }
      addFiles([...e.dataTransfer.files]);
    },
  };

  const hint = dropFields.length ? `Adds to ${[...new Set(dropFields.map((f) => f.label))].slice(0, 3).join(", ")}` : `${model?.family ?? "This model"} doesn't take reference media`;

  return { dropFields, registry, dragging, note, bgUploads, addFiles, addRef, roomFor, composerProps, hint };
}

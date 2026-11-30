/**
 * @-tags in prompts: `@image1`, `@video2`, `@audio1` point at attached
 * reference media, numbered per media type in slot order. Shared by the
 * composer (picker, badges, warnings) and the server (validation, and
 * rewriting the tags into what each model understands before sending).
 */

export type RefKind = "image" | "video" | "audio";

export function refKindOf(fieldKind: string): RefKind | null {
  if (fieldKind === "image" || fieldKind === "images") return "image";
  if (fieldKind === "video" || fieldKind === "videos") return "video";
  if (fieldKind === "audio" || fieldKind === "audios") return "audio";
  return null;
}

/** Start frames before end frames, whatever order the catalog lists them in. */
export function frameRank(name: string): number {
  if (/(^|_)(first|start|begin)/.test(name)) return 0;
  if (/(^|_)(last|end|tail|final)/.test(name)) return 2;
  return 1;
}

const GROUPS = ["main", "settings", "advanced"];
type FieldLike = { name: string; kind: string; label?: string; group?: string };

/** Media fields in the order slots are numbered: composer first, start frame before end frame. */
export function orderedMediaFields<F extends FieldLike>(fields: F[]): F[] {
  return fields
    .filter((f) => refKindOf(f.kind))
    .map((f, i) => ({ f, i }))
    .sort((a, b) => GROUPS.indexOf(a.f.group ?? "main") - GROUPS.indexOf(b.f.group ?? "main") || frameRank(a.f.name) - frameRank(b.f.name) || a.i - b.i)
    .map((x) => x.f);
}

export type RefSlot = { tag: string; kind: RefKind; n: number; field: string; label: string; url: string };

/** Every attached reference with its tag, e.g. { tag: "@image2", field: "last_frame_url", ... }. */
export function refSlots(fields: FieldLike[], params: Record<string, unknown>): RefSlot[] {
  const next: Record<RefKind, number> = { image: 0, video: 0, audio: 0 };
  const out: RefSlot[] = [];
  for (const f of orderedMediaFields(fields)) {
    const kind = refKindOf(f.kind)!;
    const v = params[f.name];
    const urls = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : typeof v === "string" && v ? [v] : [];
    for (const url of urls) {
      const n = ++next[kind];
      out.push({ tag: `@${kind}${n}`, kind, n, field: f.name, label: f.label ?? f.name, url });
    }
  }
  return out;
}

export type FoundTag = { kind: RefKind; n: number; index: number; length: number; text: string };

export function findTags(text: string): FoundTag[] {
  const out: FoundTag[] = [];
  for (const m of text.matchAll(/(^|[^\w@])@(image|video|audio)(\d{1,2})(?![\w])/gi)) {
    const lead = m[1]!.length;
    out.push({ kind: m[2]!.toLowerCase() as RefKind, n: Number(m[3]), index: m.index! + lead, length: m[0].length - lead, text: m[0].slice(lead) });
  }
  return out;
}

/** Tags in the text that point at nothing, e.g. "@image3" with two images attached. */
export function missingTags(texts: string[], slots: RefSlot[]): string[] {
  const have = new Set(slots.map((s) => `${s.kind}${s.n}`));
  const missing = new Set<string>();
  for (const t of texts) for (const tag of findTags(t)) if (!have.has(`${tag.kind}${tag.n}`)) missing.add(`@${tag.kind}${tag.n}`);
  return [...missing];
}

export type TagStyle = "cinema" | "plain";

/**
 * Cinema Studio documents one-based tokens like <<<image_1>>>. Other models
 * document no syntax, so tags become plain words ("image 1"), which reads
 * naturally in the prompt instead of a stray "@".
 */
export function tagStyleFor(endpoint: string): TagStyle {
  return endpoint.startsWith("higgsfield/cinema-studio") ? "cinema" : "plain";
}

export function renderTags(text: string, style: TagStyle): string {
  let out = "";
  let last = 0;
  for (const t of findTags(text)) {
    out += text.slice(last, t.index) + (style === "cinema" ? `<<<${t.kind}_${t.n}>>>` : `${t.kind} ${t.n}`);
    last = t.index + t.length;
  }
  return out + text.slice(last);
}

/** Every prompt string in the params: the main prompt and multi-shot prompts. */
export function promptTexts(params: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (typeof params.prompt === "string") out.push(params.prompt);
  if (Array.isArray(params.multi_prompt)) for (const s of params.multi_prompt) if (s && typeof s === "object" && typeof (s as { prompt?: unknown }).prompt === "string") out.push((s as { prompt: string }).prompt);
  return out;
}

/** The params as Higgsfield should receive them: tags rewritten for this model. */
export function wireParams(endpoint: string, params: Record<string, unknown>): Record<string, unknown> {
  const style = tagStyleFor(endpoint);
  const fix = (s: string) => (findTags(s).length ? renderTags(s, style) : s);
  const out: Record<string, unknown> = { ...params };
  if (typeof out.prompt === "string") out.prompt = fix(out.prompt);
  if (Array.isArray(out.multi_prompt)) {
    out.multi_prompt = out.multi_prompt.map((s) => (s && typeof s === "object" && typeof (s as { prompt?: unknown }).prompt === "string" ? { ...s, prompt: fix((s as { prompt: string }).prompt) } : s));
  }
  return out;
}

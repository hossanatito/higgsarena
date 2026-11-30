import { createContext } from "react";
import { ACCEPT_BY_KIND } from "@/lib/uploads";

export type Media = "image" | "video" | "audio";

/** Field kinds that take uploaded files: image, images, video, videos, audio, audios. */
export function mediaOfKind(kind: string): Media | null {
  if (kind === "image" || kind === "images") return "image";
  if (kind === "video" || kind === "videos") return "video";
  if (kind === "audio" || kind === "audios") return "audio";
  return null;
}

export function mediaOfFile(type: string): Media | null {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return null;
}

/** Start frames before end frames, whatever order the catalog lists them in. */
export function frameRank(name: string): number {
  if (/(^|_)(first|start|begin)/.test(name)) return 0;
  if (/(^|_)(last|end|tail|final)/.test(name)) return 2;
  return 1;
}

export type DropField = { name: string; label: string; kind: string; maxItems?: number };
export type DropPlan<F> = {
  /** Files per field, in the order the fields were given. */
  assign: { field: DropField; files: F[] }[];
  /** Short, plain reasons for anything that could not be placed. */
  problems: string[];
};

const PLURAL: Record<Media, string> = { image: "images", video: "videos", audio: "audio files" };

/**
 * Decide where dropped files go. Each file goes to the first field of its
 * media type that still has room, in field order (so a start frame fills
 * before an end frame). `used` is how many files each field already holds.
 */
export function planDrop<F extends { type: string; name: string }>(files: F[], fields: DropField[], used: Record<string, number>, modelLabel: string): DropPlan<F> {
  const problems: string[] = [];
  const byField = new Map<string, F[]>();
  const room = new Map(fields.map((f) => {
    const multiple = f.kind.endsWith("s");
    const limit = multiple ? (f.maxItems ?? 10) : 1;
    return [f.name, Math.max(0, limit - (used[f.name] ?? 0))];
  }));

  const leftover: Record<Media, number> = { image: 0, video: 0, audio: 0 };
  let unsupported = 0;
  for (const file of files) {
    const media = mediaOfFile(file.type);
    const accepted = media && Object.values(ACCEPT_BY_KIND).some((list) => list.split(",").includes(file.type === "image/jpg" ? "image/jpeg" : file.type));
    if (!media || !accepted) {
      unsupported++;
      continue;
    }
    const target = fields.find((f) => mediaOfKind(f.kind) === media && (room.get(f.name) ?? 0) > 0);
    if (!target) {
      leftover[media]++;
      continue;
    }
    room.set(target.name, room.get(target.name)! - 1);
    byField.set(target.name, [...(byField.get(target.name) ?? []), file]);
  }

  if (unsupported) problems.push(`${unsupported === 1 ? "One file isn't" : `${unsupported} files aren't`} a supported type. Use JPEG, PNG, WebP, GIF, MP4 or WAV.`);
  for (const media of ["image", "video", "audio"] as Media[]) {
    if (!leftover[media]) continue;
    const takes = fields.some((f) => mediaOfKind(f.kind) === media);
    problems.push(takes ? `No room for ${leftover[media] === 1 ? `one more ${media === "audio" ? "audio file" : media}` : `${leftover[media]} more ${PLURAL[media]}`}. Remove one first.` : `${modelLabel} doesn't take reference ${PLURAL[media]}.`);
  }
  return { assign: fields.filter((f) => byField.has(f.name)).map((f) => ({ field: f, files: byField.get(f.name)! })), problems };
}

/** Dropzones that are on screen register here so a drop on the composer shows progress in place. */
export type DropTarget = { add: (files: File[]) => Promise<void> };
export const DropRegistry = createContext<{ register: (id: string, t: DropTarget) => () => void } | null>(null);

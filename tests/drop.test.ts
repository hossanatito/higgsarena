import { describe, expect, it } from "vitest";
import { planDrop, type DropField } from "@/components/studio/drop-routing";

const f = (name: string, type: string) => ({ name, type });
const startEnd: DropField[] = [
  { name: "start_image", label: "Start frame", kind: "image" },
  { name: "end_image", label: "End frame", kind: "image" },
];

describe("planDrop", () => {
  it("fills fields in order, one file per single field", () => {
    const plan = planDrop([f("a.png", "image/png"), f("b.jpg", "image/jpeg")], startEnd, {}, "Kling 3.0");
    expect(plan.assign.map((a) => [a.field.name, a.files.map((x) => x.name)])).toEqual([
      ["start_image", ["a.png"]],
      ["end_image", ["b.jpg"]],
    ]);
    expect(plan.problems).toEqual([]);
  });

  it("skips fields that are already full", () => {
    const plan = planDrop([f("b.png", "image/png")], startEnd, { start_image: 1 }, "Kling 3.0");
    expect(plan.assign).toEqual([{ field: startEnd[1], files: [expect.objectContaining({ name: "b.png" })] }]);
  });

  it("respects maxItems on multi-file fields and reports the overflow", () => {
    const refs: DropField[] = [{ name: "images", label: "References", kind: "images", maxItems: 2 }];
    const plan = planDrop([f("1.png", "image/png"), f("2.png", "image/png"), f("3.png", "image/png")], refs, { images: 1 }, "Seedance 2.0");
    expect(plan.assign[0]!.files).toHaveLength(1);
    expect(plan.problems[0]).toMatch(/No room for 2 more images/);
  });

  it("routes by media type", () => {
    const mixed: DropField[] = [{ name: "image", label: "Image", kind: "image" }, { name: "video", label: "Motion video", kind: "video" }];
    const plan = planDrop([f("clip.mp4", "video/mp4"), f("still.webp", "image/webp")], mixed, {}, "Kling Motion");
    expect(Object.fromEntries(plan.assign.map((a) => [a.field.name, a.files[0]!.name]))).toEqual({ image: "still.webp", video: "clip.mp4" });
  });

  it("explains when the model takes no files of that type", () => {
    const plan = planDrop([f("a.png", "image/png")], [], {}, "SOUL V2");
    expect(plan.assign).toEqual([]);
    expect(plan.problems).toEqual(["SOUL V2 doesn't take reference images."]);
  });

  it("rejects types the upload API won't accept", () => {
    const plan = planDrop([f("doc.pdf", "application/pdf"), f("a.heic", "image/heic")], startEnd, {}, "Kling");
    expect(plan.assign).toEqual([]);
    expect(plan.problems[0]).toMatch(/2 files aren't a supported type/);
  });
});

describe("frameRank", () => {
  it("puts first and start frames before last and end frames", async () => {
    const { frameRank } = await import("@/components/studio/drop-routing");
    const names = ["last_frame_url", "first_frame_url", "image_url", "end_image", "start_image"];
    expect([...names].sort((a, b) => frameRank(a) - frameRank(b))).toEqual(["first_frame_url", "start_image", "image_url", "last_frame_url", "end_image"]);
  });
});

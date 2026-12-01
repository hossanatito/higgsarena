import { describe, expect, it } from "vitest";
import { findTags, missingTags, promptTexts, refSlots, renderTags, wireParams } from "@/lib/prompt-refs";

const fields = [
  { name: "last_frame_url", kind: "image", label: "Last frame", group: "main" },
  { name: "first_frame_url", kind: "image", label: "First frame", group: "main" },
  { name: "video_urls", kind: "videos", label: "Videos", group: "main" },
  { name: "prompt", kind: "prompt", label: "Prompt", group: "main" },
];

describe("prompt tags", () => {
  it("numbers slots per media type, start frame first", () => {
    const slots = refSlots(fields, { first_frame_url: "https://a/1.png", last_frame_url: "https://a/2.png", video_urls: ["https://a/v1.mp4", "https://a/v2.mp4"] });
    expect(slots.map((s) => `${s.tag}:${s.field}`).sort()).toEqual(["@image1:first_frame_url", "@image2:last_frame_url", "@video1:video_urls", "@video2:video_urls"]);
  });

  it("finds tags but not emails or partial words", () => {
    expect(findTags("Use @image1, then @Video2. mail me@image3 or @images").map((t) => t.text)).toEqual(["@image1", "@Video2"]);
  });

  it("reports tags that point at nothing", () => {
    const slots = refSlots(fields, { first_frame_url: "https://a/1.png" });
    expect(missingTags(["@image1 walks into @image2 with @video1"], slots)).toEqual(["@image2", "@video1"]);
  });

  it("rewrites tags for Cinema Studio and as plain words elsewhere", () => {
    expect(renderTags("Put @image1 in @video2.", "cinema")).toBe("Put <<<image_1>>> in <<<video_2>>>.");
    expect(renderTags("Put @image1 in @video2.", "plain")).toBe("Put image 1 in video 2.");
  });

  it("rewrites the main and multi-shot prompts only when sending", () => {
    const params = { prompt: "@image1 waves", multi_prompt: [{ prompt: "@image1 turns", duration: 2 }], seed: 4 };
    expect(wireParams("higgsfield/cinema-studio/4.0", params)).toEqual({ prompt: "<<<image_1>>> waves", multi_prompt: [{ prompt: "<<<image_1>>> turns", duration: 2 }], seed: 4 });
    expect(params.prompt).toBe("@image1 waves");
    expect(promptTexts(params)).toEqual(["@image1 waves", "@image1 turns"]);
  });
});

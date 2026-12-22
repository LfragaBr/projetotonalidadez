import { describe, expect, it } from "vitest";
import { extractYouTubeVideoId } from "./AudioSourcePanel";

describe("extractYouTubeVideoId", () => {
  const id = "c7hw86kSAvw";

  it.each([
    [id, id],
    [`https://www.youtube.com/watch?v=${id}`, id],
    [`https://youtu.be/${id}?si=share`, id],
    [`https://youtube.com/shorts/${id}`, id],
    [`https://www.youtube.com/embed/${id}`, id],
    [`https://music.youtube.com/watch?v=${id}&list=RD${id}`, id],
    [`https://m.youtube.com/watch?v=${id}`, id]
  ])("extracts video ID from %s", (input, expected) => {
    expect(extractYouTubeVideoId(input)).toBe(expected);
  });

  it("rejects unrelated hosts and malformed IDs", () => {
    expect(extractYouTubeVideoId("https://youtube.com.evil.test/watch?v=" + id)).toBeNull();
    expect(extractYouTubeVideoId("https://example.com/" + id)).toBeNull();
    expect(extractYouTubeVideoId("short-id")).toBeNull();
  });
});

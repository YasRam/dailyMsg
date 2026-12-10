import { describe, expect, it } from "vitest";
import { getYouTubeId } from "../../src/lib/youtube";

describe("getYouTubeId", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/xI199CRr-EU", "xI199CRr-EU"],
    ["https://youtu.be/KYUc74Pqllc?si=PT65nZ9RZiApi", "KYUc74Pqllc"],
    ["https://music.youtube.com/watch?v=-RRhn-4c_Kw", "-RRhn-4c_Kw"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (url, id) => expect(getYouTubeId(url)).toBe(id));

  it("ignores non-YouTube links", () => {
    expect(getYouTubeId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(getYouTubeId(null)).toBeNull();
  });
});

import { describe, expect, it, vi } from "vitest";
import { numberSetting } from "./numberSetting";

describe("numberSetting", () => {
  it("keeps 0, so the limit can stop all email", () => {
    expect(numberSetting("LIMIT", "0", 100)).toBe(0);
  });

  it("reads a number", () => {
    expect(numberSetting("LIMIT", " 25 ", 100)).toBe(25);
  });

  it.each([undefined, "", " "])("gives the fallback for %j", (value) => {
    expect(numberSetting("LIMIT", value, 100)).toBe(100);
  });

  it.each(["abc", "-1", "Infinity"])(
    "gives the fallback and logs for %j",
    (value) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(numberSetting("LIMIT", value, 100)).toBe(100);
      expect(error).toHaveBeenCalledOnce();
      error.mockRestore();
    },
  );
});

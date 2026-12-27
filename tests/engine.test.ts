import { describe, expect, it } from "vitest";
import { TITLE } from "../src/project/defaults";
import { LOOKS } from "../src/project/looks";
import { rightToLeft, titleStep } from "../src/engine/titles";
import { wheelToColour } from "../src/engine/wheels";
import { megabytes, shortTime, timecode } from "../src/ui/time";

describe("colour wheels", () => {
  it("does nothing in the middle", () => {
    expect(wheelToColour({ x: 0, y: 0, level: 0 }, 1).map(Math.abs)).toEqual([0, 0, 0]);
  });

  it("pulls to red on the right, to green and blue on the left", () => {
    const [red, green, blue] = wheelToColour({ x: 1, y: 0, level: 0 }, 1);
    expect(red).toBeCloseTo(1);
    expect(green).toBeCloseTo(-0.5);
    expect(blue).toBeCloseTo(-0.5);
    const up = wheelToColour({ x: -0.5, y: Math.sqrt(3) / 2, level: 0 }, 1);
    expect(up.indexOf(Math.max(...up))).toBe(1);
  });

  it("changes the colour without changing the brightness", () => {
    for (const { look } of LOOKS) {
      for (const wheel of [look.low, look.mid, look.high]) {
        const sum = wheelToColour({ ...wheel, level: 0 }, 1).reduce((a, b) => a + b, 0);
        expect(sum).toBeCloseTo(0, 9);
      }
    }
  });
});

describe("titles", () => {
  it("knows Urdu and Arabic", () => {
    expect(rightToLeft("قینچی")).toBe(true);
    expect(rightToLeft("Scissors")).toBe(false);
  });

  it("is drawn again only while it moves", () => {
    const title = { ...TITLE, text: "Two words" };
    expect(titleStep(title, 3, 90)).toBe(3);
    expect(titleStep(title, 50, 90)).toBe(-1);
    expect(titleStep(title, 85, 90)).toBe(85);
    expect(titleStep({ ...title, motion: "none" }, 3, 90)).toBe(-1);
  });
});

describe("numbers", () => {
  it("writes times and sizes", () => {
    expect(timecode(24 * 61 + 7, 24)).toBe("01:01:07");
    expect(shortTime(75.4)).toBe("1:15");
    expect(megabytes(3_800_000)).toBe("3.8 MB");
    expect(megabytes(12_000)).toBe("12 KB");
  });
});

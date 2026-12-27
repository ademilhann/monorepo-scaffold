import { expect, it } from "vitest";
import { moved, WHOLE_PICTURE, zoomed } from "../../src/zoom";

it("keeps the point under the finger in place", () => {
  expect(zoomed(WHOLE_PICTURE, 2, { x: 100, y: 50 })).toEqual({ scale: 2, x: -100, y: -50 });
});

it("returns to the whole picture and never beyond", () => {
  expect(zoomed({ scale: 2, x: -100, y: -50 }, 0.1, { x: 0, y: 0 })).toEqual(WHOLE_PICTURE);
});

it("cannot be dragged off the screen", () => {
  expect(moved({ scale: 2, x: 0, y: 0 }, { x: 900, y: -900 }, { x: 400, y: 300 })).toEqual({ scale: 2, x: 200, y: -150 });
});

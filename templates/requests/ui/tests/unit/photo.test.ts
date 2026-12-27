import { expect, it } from "vitest";
import { fitted } from "../../src/photo";

it("makes a large photo smaller and leaves a small one alone", () => {
  expect(fitted(4032, 3024)).toEqual({ width: 1568, height: 1176 });
  expect(fitted(800, 600)).toEqual({ width: 800, height: 600 });
});

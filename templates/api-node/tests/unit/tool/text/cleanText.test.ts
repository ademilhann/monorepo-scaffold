import { expect, test } from "vitest";
import { cleanText } from "../../../../src/tool/text/cleanText.ts";

test("one space stays between words", () => {
  expect(cleanText("  Ada \n Lovelace ")).toBe("Ada Lovelace");
});

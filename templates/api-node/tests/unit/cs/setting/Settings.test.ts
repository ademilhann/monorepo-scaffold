import { expect, test } from "vitest";
import { settingsFrom } from "../../../../src/cs/setting/Settings.ts";

test("the port has a default", () => {
  expect(settingsFrom({}, "1.0.0").port).toBe(8080);
});

test("the environment wins", () => {
  expect(settingsFrom({ PORT: "9080" }, "1.0.0").port).toBe(9080);
});

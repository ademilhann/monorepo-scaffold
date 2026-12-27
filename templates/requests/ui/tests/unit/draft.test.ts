import { afterEach, expect, it } from "vitest";
import { forgetDrafts, hasDraft } from "../../src/draft";

afterEach(() => localStorage.clear());

it("forgets every draft but nothing else at sign-out", () => {
  localStorage.setItem("requests-draft:grace/new", "Half");
  localStorage.setItem("other", "stays");
  expect(hasDraft("grace/new")).toBe(true);
  forgetDrafts();
  expect(hasDraft("grace/new")).toBe(false);
  expect(localStorage.getItem("other")).toBe("stays");
});

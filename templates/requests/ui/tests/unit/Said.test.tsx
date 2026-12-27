import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { Message } from "../../src/model";
import { Lines } from "../../src/parts/Lines";
import { Said } from "../../src/parts/Said";

afterEach(cleanup);

const say = (author: "agent" | "user", text: string) => {
  const message: Message = { id: 1, author, kind: "text", text, createdAt: "2026-12-26T12:00:00Z" };
  return render(<Said message={message} requestId={1} folded={false} />).container;
};

it("shows the bold words and the lists of an agent", () => {
  const shown = say("agent", "Take care:\n\n1. Download it.\n2. Upload it.\n\n- **Empty line:** Its state is cleared.\n- **Old file:** It is written over.");
  expect(screen.getAllByRole("listitem").map((item) => item.textContent?.trim())).toEqual([
    "Download it.",
    "Upload it.",
    "Empty line: Its state is cleared.",
    "Old file: It is written over.",
  ]);
  expect(screen.getByText("Empty line:").tagName).toBe("STRONG");
  expect(shown.textContent).not.toContain("**");
});

it("keeps the line breaks of an agent", () => {
  expect(say("agent", "First line\nSecond line").querySelector("br")).not.toBeNull();
});

it("opens a link of an agent in a new tab and never runs its HTML or loads its picture", () => {
  const shown = say("agent", "[Orders](https://admin.example) <img src=x> ![picture](https://example.com/a.png)");
  expect(screen.getByRole("link", { name: "Orders" }).getAttribute("target")).toBe("_blank");
  expect(shown.querySelector("img")).toBeNull();
});

it("shows what the person wrote exactly as written", () => {
  expect(say("user", "2 * 3 * 4 and **note**").querySelector("p")?.textContent).toBe("2 * 3 * 4 and **note**");
});

it("shows the bold words in the lines of a summary", () => {
  render(<Lines title="What will change" lines={["The **Actions** menu gets a download."]} />);
  expect(screen.getByText("Actions").tagName).toBe("STRONG");
});

it("links the files of a message by their names", () => {
  const message: Message = { id: 1, author: "user", kind: "text", text: "Look", createdAt: "2026-12-26T12:00:00Z", payload: { documents: [{ id: "f1", name: "list.pdf" }] } };
  render(<Said message={message} requestId={7} folded={false} />);
  expect(screen.getByRole("link", { name: "list.pdf" }).getAttribute("href")).toBe("/api/requests/7/pictures/f1");
});

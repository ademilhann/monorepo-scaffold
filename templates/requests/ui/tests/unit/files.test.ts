import { expect, it } from "vitest";
import { taken } from "../../src/files";

const file = (name: string, type = "", size = 1) => new File([new Uint8Array(size)], name, { type });

it("takes photos and readable files", () => {
  const files = [file("a.png", "image/png"), file("List.PDF"), file("b.html"), file("c.md")];
  expect(taken(files, 4)).toEqual({ files, problem: null });
});

it("says why a file is left out and keeps the others", () => {
  const good = file("a.md");
  expect(taken([good, file("table.xlsx")], 4)).toEqual({ files: [good], problem: "Only photos and PDF, HTML or MD files can be added." });
  expect(taken([file("b.pdf", "", 5 * 1024 * 1024 + 1)], 4)).toEqual({ files: [], problem: "The file is too large. The limit is 5 MB." });
});

it("stops at the room that is left", () => {
  const files = [file("a.md"), file("b.md")];
  expect(taken(files, 1)).toEqual({ files: files.slice(0, 1), problem: "You can add at most 4 files to a message." });
});

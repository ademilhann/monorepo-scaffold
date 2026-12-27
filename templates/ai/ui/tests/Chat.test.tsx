import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";
import { Chat } from "../src/Chat";

const idle = { messages: [], isBusy: false, problem: "", send: async () => {} };

test("text from the agent is shown as text, never as markup", () => {
  const html = renderToString(<Chat conversation={{ ...idle, messages: [{ role: "assistant", text: "<b>hi</b>" }] }} />);
  expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
});

test("a problem is announced", () => {
  expect(renderToString(<Chat conversation={{ ...idle, problem: "down" }} />)).toContain('role="alert"');
});

test("nothing can be sent while an answer is on its way", () => {
  expect(renderToString(<Chat conversation={{ ...idle, isBusy: true }} />)).toContain('<button disabled=""');
});

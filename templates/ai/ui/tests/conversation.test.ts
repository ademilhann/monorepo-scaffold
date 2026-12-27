import { afterEach, expect, test, vi } from "vitest";
import { sendMessage } from "../src/conversation";

afterEach(() => vi.unstubAllGlobals());

test("a message is posted to its conversation", async () => {
  const fetch = vi.fn(async () => Response.json({ role: "assistant", text: "Hello" }));
  vi.stubGlobal("fetch", fetch);
  expect((await sendMessage("a/b", "hi")).text).toBe("Hello");
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/conversations/a%2Fb/messages",
    expect.objectContaining({ method: "POST", body: '{"text":"hi"}' }),
  );
});

test("an error status is a failure", async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 502 }));
  await expect(sendMessage("one", "hi")).rejects.toThrow("502");
});

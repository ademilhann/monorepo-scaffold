import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { questionOf, startBridge } from "../plugins/models/ollama/gemini-bridge.mjs";

const seen = [];
let answers = [];
let status = 200;
let ollama;
let bridge;

before(async () => {
  ollama = createServer(async (request, response) => {
    const body = JSON.parse(Buffer.concat(await request.toArray()).toString());
    seen.push({ place: request.url, key: request.headers.authorization, body });
    response.writeHead(status);
    response.end(answers.map((answer) => `${JSON.stringify(answer)}\n`).join(""));
  });
  await new Promise((resolve) => ollama.listen(0, "127.0.0.1", resolve));
  bridge = await startBridge({ address: `http://127.0.0.1:${ollama.address().port}`, model: "qwen3-coder", context: 65536, key: "mine" });
});

after(() => {
  ollama.close();
  bridge.close();
});

const send = (action, body) =>
  fetch(`http://127.0.0.1:${bridge.address().port}/v1beta/models/gemini-pro:${action}`, { method: "POST", body: JSON.stringify(body) });

const HELLO = { contents: [{ role: "user", parts: [{ text: "hello" }] }] };
const END = { message: { role: "assistant", content: "" }, done: true, done_reason: "stop", prompt_eval_count: 12, eval_count: 3 };

test("a conversation with tools is asked the way ollama understands it", () => {
  const question = questionOf(
    {
      systemInstruction: { parts: [{ text: "Be brief." }] },
      contents: [
        { role: "user", parts: [{ text: "Read it." }] },
        { role: "model", parts: [{ text: "I will look", thought: true }, { functionCall: { name: "read_file", args: { path: "a.txt" } } }] },
        { role: "user", parts: [{ functionResponse: { name: "read_file", response: { output: "content" } } }, { text: "Go on." }] },
      ],
      tools: [{ functionDeclarations: [{ name: "read_file", description: "Reads", parameters: { type: "OBJECT", properties: { path: { type: "STRING" } } } }] }],
      generationConfig: { temperature: 0, responseMimeType: "text/plain" },
    },
    { model: "qwen3-coder", context: 4096 },
  );
  assert.deepEqual(question, {
    model: "qwen3-coder",
    stream: true,
    messages: [
      { role: "system", content: "Be brief." },
      { role: "user", content: "Read it." },
      { role: "assistant", content: "", tool_calls: [{ function: { name: "read_file", arguments: { path: "a.txt" } } }] },
      { role: "tool", tool_name: "read_file", content: "content" },
      { role: "user", content: "Go on." },
    ],
    tools: [{ type: "function", function: { name: "read_file", description: "Reads", parameters: { type: "object", properties: { path: { type: "string" } } } } }],
    options: { num_ctx: 4096, temperature: 0 },
  });
});

test("an answer in a fixed shape is asked for with its schema", () => {
  const schema = { type: "object", properties: { ok: { type: "boolean" } } };
  const question = questionOf({ ...HELLO, generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema } }, { model: "m" });
  assert.deepEqual(question.format, schema);
});

test("the answer comes back piece by piece", async () => {
  answers = [
    { message: { content: "", thinking: "hm" }, done: false },
    { message: { content: "He" }, done: false },
    { message: { content: "llo", tool_calls: [{ function: { name: "glob", arguments: { pattern: "*" } } }] }, done: false },
    END,
  ];
  const response = await send("streamGenerateContent?alt=sse", HELLO);
  const pieces = (await response.text()).trim().split("\n\n").map((piece) => JSON.parse(piece.replace("data: ", "")));
  assert.deepEqual(pieces.flatMap(({ candidates }) => candidates[0].content.parts), [
    { text: "hm", thought: true },
    { text: "He" },
    { text: "llo" },
    { functionCall: { name: "glob", args: { pattern: "*" } } },
  ]);
  assert.equal(pieces.at(-1).candidates[0].finishReason, "STOP");
  assert.deepEqual(pieces.at(-1).usageMetadata, { promptTokenCount: 12, candidatesTokenCount: 3, totalTokenCount: 15 });
  assert.equal(seen.at(-1).place, "/api/chat");
  assert.equal(seen.at(-1).key, "Bearer mine");
  assert.equal(seen.at(-1).body.model, "qwen3-coder");
});

test("or as a whole", async () => {
  answers = [{ message: { content: "He" }, done: false }, { message: { content: "llo" }, done: false }, END];
  const { candidates } = await (await send("generateContent", HELLO)).json();
  assert.deepEqual(candidates[0].content.parts, [{ text: "Hello" }]);
});

test("a problem of the server is told, not swallowed", async () => {
  status = 404;
  answers = [{ error: "model not found" }];
  const response = await send("generateContent", HELLO);
  status = 200;
  assert.equal(response.status, 404);
  assert.match((await response.json()).error.message, /model not found/);
});

test("tokens are counted roughly, because ollama has no counter", async () => {
  const { totalTokens } = await (await send("countTokens", HELLO)).json();
  assert.ok(totalTokens > 0);
});

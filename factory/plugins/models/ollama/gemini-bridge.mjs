import { createServer, request as plainRequest } from "node:http";
import { request as safeRequest } from "node:https";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const LOCAL = "127.0.0.1";
const LETTERS_IN_A_TOKEN = 4;
const PARENT_CHECK_MS = 2000;

const plainSchema = (schema) => {
  if (Array.isArray(schema)) return schema.map(plainSchema);
  if (schema === null || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, key === "type" && typeof value === "string" ? value.toLowerCase() : plainSchema(value)]));
};

const textOf = (parts) => parts.filter(({ text, thought }) => text && !thought).map(({ text }) => text).join("\n");

const answerText = (response = {}) => {
  const answer = response.output ?? response.error ?? response;
  return typeof answer === "string" ? answer : JSON.stringify(answer);
};

const messagesOf = ({ role, parts = [] }) => {
  const calls = parts.filter(({ functionCall }) => functionCall).map(({ functionCall: { name, args = {} } }) => ({ function: { name, arguments: args } }));
  const answers = parts.filter(({ functionResponse }) => functionResponse).map(({ functionResponse: { name, response } }) => ({ role: "tool", tool_name: name, content: answerText(response) }));
  const images = parts.filter(({ inlineData }) => inlineData?.mimeType?.startsWith("image/")).map(({ inlineData }) => inlineData.data);
  const content = textOf(parts);
  if (!content && calls.length === 0 && images.length === 0) return answers;
  const message = { role: role === "model" ? "assistant" : "user", content, ...(calls.length > 0 && { tool_calls: calls }), ...(images.length > 0 && { images }) };
  return [...answers, message];
};

const toolsOf = (tools = []) =>
  tools
    .flatMap(({ functionDeclarations = [] }) => functionDeclarations)
    .map(({ name, description = "", parametersJsonSchema, parameters }) => ({
      type: "function",
      function: { name, description, parameters: parametersJsonSchema ?? plainSchema(parameters) ?? { type: "object", properties: {} } },
    }));

const formatOf = ({ responseMimeType, responseJsonSchema, responseSchema }) =>
  responseMimeType === "application/json" ? (responseJsonSchema ?? plainSchema(responseSchema) ?? "json") : undefined;

const systemText = (instruction) => (typeof instruction === "string" ? instruction : textOf(instruction?.parts ?? []));

export const questionOf = ({ contents = [], systemInstruction, tools, generationConfig = {} }, { model, context }) => {
  const system = systemText(systemInstruction);
  const wanted = toolsOf(tools);
  const format = formatOf(generationConfig);
  const { temperature, topP, maxOutputTokens } = generationConfig;
  const options = { num_ctx: context, temperature, top_p: topP, num_predict: maxOutputTokens };
  return {
    model,
    stream: true,
    messages: [...(system ? [{ role: "system", content: system }] : []), ...contents.flatMap(messagesOf)],
    ...(wanted.length > 0 && { tools: wanted }),
    ...(format && { format }),
    options: Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
  };
};

const partsOf = ({ content, thinking, tool_calls: calls = [] } = {}) => [
  ...(thinking ? [{ text: thinking, thought: true }] : []),
  ...(content ? [{ text: content }] : []),
  ...calls.map(({ function: { name, arguments: args } }) => ({ functionCall: { name, args: typeof args === "string" ? JSON.parse(args) : (args ?? {}) } })),
];

export const answerOf = ({ message, done, done_reason: reason, prompt_eval_count: read = 0, eval_count: written = 0 }) => ({
  candidates: [{ index: 0, content: { role: "model", parts: partsOf(message) }, ...(done && { finishReason: reason === "length" ? "MAX_TOKENS" : "STOP" }) }],
  ...(done && { usageMetadata: { promptTokenCount: read, candidatesTokenCount: written, totalTokenCount: read + written } }),
});

const isPlainText = ({ text, thought }) => text !== undefined && !thought;

const joined = (parts) =>
  parts.reduce((done, part) => {
    const last = done.at(-1);
    return last && isPlainText(last) && isPlainText(part) ? [...done.slice(0, -1), { text: last.text + part.text }] : [...done, part];
  }, []);

const wholeOf = (answers) => {
  const last = answers.at(-1);
  const parts = joined(answers.flatMap(({ candidates }) => candidates[0].content.parts));
  return { ...last, candidates: [{ ...last.candidates[0], content: { role: "model", parts } }] };
};

const ask = (question, { address, key }) =>
  new Promise((resolve, reject) => {
    const send = address.startsWith("https:") ? safeRequest : plainRequest;
    const headers = { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) };
    const call = send(`${address}/api/chat`, { method: "POST", headers }, resolve);
    call.on("error", reject);
    call.end(JSON.stringify(question));
  });

const wholeText = async (stream) => Buffer.concat(await stream.toArray()).toString("utf8");

const sendJson = (response, status, body) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

const sendProblem = (response, status, message) => sendJson(response, status, { error: { code: status, message: `the model server: ${message}`, status: "UNAVAILABLE" } });

async function* answersIn(stream) {
  for await (const line of createInterface({ input: stream })) {
    if (!line.trim()) continue;
    const part = JSON.parse(line);
    if (part.error) throw new Error(part.error);
    yield answerOf(part);
  }
}

const reply = async (body, isStream, server, response) => {
  const answer = await ask(questionOf(body, server), server);
  if (answer.statusCode !== 200) return sendProblem(response, answer.statusCode, (await wholeText(answer)).slice(0, 500));
  if (!isStream) return sendJson(response, 200, wholeOf(await Array.fromAsync(answersIn(answer))));
  response.writeHead(200, { "content-type": "text/event-stream" });
  for await (const part of answersIn(answer)) response.write(`data: ${JSON.stringify(part)}\n\n`);
  return response.end();
};

const serve = async (request, response, server) => {
  const action = new URL(request.url, "http://bridge").pathname.split(":").at(-1);
  const body = JSON.parse((await wholeText(request)) || "{}");
  if (action === "countTokens") return sendJson(response, 200, { totalTokens: Math.ceil(JSON.stringify(body).length / LETTERS_IN_A_TOKEN) });
  if (!["generateContent", "streamGenerateContent"].includes(action)) return sendProblem(response, 404, `${action} is not something it can do`);
  return reply(body, action === "streamGenerateContent", server, response);
};

export const startBridge = (server) =>
  new Promise((resolve) => {
    const bridge = createServer((request, response) =>
      serve(request, response, server).catch(({ message }) => (response.headersSent ? response.destroy() : sendProblem(response, 502, message))),
    );
    bridge.requestTimeout = 0;
    bridge.listen(0, LOCAL, () => resolve(bridge));
  });

const endWithParent = () => {
  const parent = process.ppid;
  setInterval(() => process.ppid === parent || process.exit(), PARENT_CHECK_MS).unref();
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [, , address, model, context] = process.argv;
  const bridge = await startBridge({ address, model, context: context ? Number(context) : undefined, key: process.env.MODEL_API_KEY });
  endWithParent();
  console.log(bridge.address().port);
}

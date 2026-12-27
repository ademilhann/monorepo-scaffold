import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Fault } from "../tech/fault/Fault.ts";

const UNEXPECTED = "unexpected";
const READY_PATH = "GET /_monitoring/ready";

export type Endpoint = (query: URLSearchParams) => unknown;
export type Routes = Readonly<Record<string, Endpoint>>;

const send = (response: ServerResponse, status: number, body: unknown): void => {
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
};

const sendError = (response: ServerResponse, error: unknown): void => {
  if (error instanceof Fault) {
    send(response, 400, { code: error.code });
    return;
  }
  console.error(error);
  send(response, 500, { code: UNEXPECTED });
};

const answer = async (routes: Routes, request: IncomingMessage, response: ServerResponse): Promise<void> => {
  const [path, query] = (request.url ?? "/").split("?", 2);
  const route = `${request.method} ${path}`;
  if (route === READY_PATH) {
    response.end("OK");
    return;
  }
  if (!Object.hasOwn(routes, route)) {
    send(response, 404, { code: "not-found" });
    return;
  }
  send(response, 200, await routes[route](new URLSearchParams(query)));
};

export const serverOf = (routes: Routes, corsOrigin: string): Server =>
  createServer((request, response) => {
    if (corsOrigin) response.setHeader("Access-Control-Allow-Origin", corsOrigin);
    answer(routes, request, response).catch((error: unknown) => sendError(response, error));
  });

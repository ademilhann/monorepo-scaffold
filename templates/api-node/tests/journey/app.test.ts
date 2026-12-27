import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { appOf } from "../../src/di/app.ts";

const server = appOf({ port: 0, corsOrigin: "*", version: "1.2.3" });
let address: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  address = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

test.each([
  ["/_monitoring/ready", 200, "OK"],
  ["/api/v1/greetings", 200, '{"message":"Hello World"}'],
  ["/api/v1/greetings?name=Ada", 200, '{"message":"Hello Ada"}'],
  [`/api/v1/greetings?name=${"a".repeat(51)}`, 400, '{"code":"greeting.name-too-long"}'],
  ["/bff/v1/home", 200, '{"greeting":"Hello World","version":"1.2.3"}'],
  ["/nothing", 404, '{"code":"not-found"}'],
])("%s answers", async (path, status, body) => {
  const response = await fetch(address + path);
  expect(response.status).toBe(status);
  expect(await response.text()).toBe(body);
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
});

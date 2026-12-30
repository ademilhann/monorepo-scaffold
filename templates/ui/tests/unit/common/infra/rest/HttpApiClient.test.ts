import { expect, test, vi } from "vitest";
import { HttpApiClient } from "@shared/infra/rest/HttpApiClient";

const answer = (ok: boolean, status: number) => async () => ({ ok, status, json: async () => ({ message: "Hello Ada" }) });

test("the parameters are part of the address", async () => {
  const get = vi.fn(answer(true, 200));
  const body = await new HttpApiClient("https://api.example", get).get("/api/v1/greetings", { name: "Ada & co" });
  expect(body).toEqual({ message: "Hello Ada" });
  expect(get).toHaveBeenCalledWith("https://api.example/api/v1/greetings?name=Ada%20%26%20co");
});

test("a path without parameters stays as it is", async () => {
  const get = vi.fn(answer(true, 200));
  await new HttpApiClient("https://api.example", get).get("/api/v1/greetings");
  expect(get).toHaveBeenCalledWith("https://api.example/api/v1/greetings");
});

test("an error status is a failure", async () => {
  const api = new HttpApiClient("https://api.example", answer(false, 500));
  await expect(api.get("/api/v1/greetings")).rejects.toThrow("500");
});

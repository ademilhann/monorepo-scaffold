import { expect, test, vi } from "vitest";
import { HttpGreetingRepository } from "@shared/infra/greeting/HttpGreetingRepository";

const answer = (ok: boolean, status: number) => async () => ({ ok, status, json: async () => ({ message: "Hello Ada" }) });

test("the greeting comes from the API", async () => {
  const get = vi.fn(answer(true, 200));
  const greeting = await new HttpGreetingRepository("https://api.example", get).greet("Ada & co");
  expect(greeting.message).toBe("Hello Ada");
  expect(get).toHaveBeenCalledWith("https://api.example/api/v1/greetings?name=Ada%20%26%20co");
});

test("an error status is a failure", async () => {
  const repository = new HttpGreetingRepository("https://api.example", answer(false, 500));
  await expect(repository.greet("Ada")).rejects.toThrow("500");
});

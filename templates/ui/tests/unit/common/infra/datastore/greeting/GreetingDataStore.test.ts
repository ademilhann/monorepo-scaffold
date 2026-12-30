import { expect, test, vi } from "vitest";
import { GreetingDataStore } from "@shared/infra/datastore/greeting/GreetingDataStore";

test("the greeting comes from the API", async () => {
  const get = vi.fn(async () => ({ message: "Hello Ada" }));
  const greeting = await new GreetingDataStore({ get }).read("Ada");
  expect(greeting.message).toBe("Hello Ada");
  expect(get).toHaveBeenCalledWith("/api/v1/greetings", { name: "Ada" });
});

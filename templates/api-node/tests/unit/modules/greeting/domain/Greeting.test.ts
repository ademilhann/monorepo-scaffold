import { expect, test } from "vitest";
import { GreetingService, MAX_NAME_LENGTH } from "../../../../../src/modules/greeting/domain/Greeting.ts";

const service = new GreetingService({ defaultName: () => "World" });

test("without a name the default audience is greeted", () => {
  expect(service.greet("  ").message).toBe("Hello World");
});

test("a name is greeted", () => {
  expect(service.greet(" Ada ").message).toBe("Hello Ada");
});

test("a name may have fifty characters", () => {
  expect(() => service.greet("ş".repeat(MAX_NAME_LENGTH))).not.toThrow();
  expect(() => service.greet("ş".repeat(MAX_NAME_LENGTH + 1))).toThrow("greeting.name-too-long");
});

import { expect, test } from "vitest";
import { MAX_NAME_LENGTH } from "../../../../../../src/modules/greeting/domain/GreetingName.ts";
import { GreetingQueryService } from "../../../../../../src/modules/greeting/domain/service/GreetingQueryService.ts";

const service = new GreetingQueryService({ defaultName: () => "World" });

test("without a name the default audience is greeted", () => {
  expect(service.greet("  ").message).toBe("Hello World");
});

test("a name is greeted", () => {
  expect(service.greet(" Ada ").message).toBe("Hello Ada");
});

test("a name may have fifty characters", () => {
  expect(() => service.greet("é".repeat(MAX_NAME_LENGTH))).not.toThrow();
  expect(() => service.greet("é".repeat(MAX_NAME_LENGTH + 1))).toThrow("greeting.name-too-long");
});

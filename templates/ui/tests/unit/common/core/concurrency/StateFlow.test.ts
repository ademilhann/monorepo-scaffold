import { expect, test, vi } from "vitest";
import { MutableStateFlow } from "@shared/core/concurrency/StateFlow";

test("a listener hears every change until it leaves", () => {
  const counter = new MutableStateFlow(0);
  const listener = vi.fn();
  const leave = counter.subscribe(listener);
  counter.emit(1);
  leave();
  counter.emit(2);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(counter.getValue()).toBe(2);
});

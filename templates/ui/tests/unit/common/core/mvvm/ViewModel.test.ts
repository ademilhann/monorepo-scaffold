import { expect, test, vi } from "vitest";
import { ViewModel } from "@shared/core/mvvm/ViewModel";

class Counter extends ViewModel<number> {
  constructor() {
    super(0);
  }

  increase = (): void => this.setState(this.getState() + 1);
}

test("a listener hears every change until it leaves", () => {
  const counter = new Counter();
  const listener = vi.fn();
  const leave = counter.subscribe(listener);
  counter.increase();
  leave();
  counter.increase();
  expect(listener).toHaveBeenCalledTimes(1);
  expect(counter.getState()).toBe(2);
});

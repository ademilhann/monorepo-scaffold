import { expect, test, vi } from "vitest";
import { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";

test("the name is sent without the spaces around it", async () => {
  const greet = vi.fn(async (name: string) => ({ message: name }));
  await new GreetUseCase({ greet }).execute(" Ada ");
  expect(greet).toHaveBeenCalledWith("Ada");
});

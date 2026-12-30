import { expect, test, vi } from "vitest";
import { ReadGreetingUseCase } from "@shared/domain/usecase/public/greeting/ReadGreetingUseCase";

test("the name is sent without the spaces around it", async () => {
  const read = vi.fn(async (name: string) => ({ message: name }));
  await new ReadGreetingUseCase({ read }).execute(" Ada ");
  expect(read).toHaveBeenCalledWith("Ada");
});

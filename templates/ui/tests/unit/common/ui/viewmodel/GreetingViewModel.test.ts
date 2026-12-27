import { expect, test } from "vitest";
import type { GreetingRepository } from "@shared/domain/greeting/Greeting";
import { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";
import { LocalGreetingRepository } from "@shared/infra/greeting/LocalGreetingRepository";
import { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";

const viewModelWith = (repository: GreetingRepository) => new GreetingViewModel(new GreetUseCase(repository));

test("it starts loading and then shows the greeting", async () => {
  const viewModel = viewModelWith(new LocalGreetingRepository());
  expect(viewModel.getState().isLoading).toBe(true);
  await viewModel.load();
  expect(viewModel.getState()).toEqual({ title: "Hello World", isLoading: false });
});

test("a failure is told in words", async () => {
  const viewModel = viewModelWith({ greet: () => Promise.reject(new Error("down")) });
  await viewModel.load();
  expect(viewModel.getState()).toEqual({ title: "The API does not answer", isLoading: false });
});

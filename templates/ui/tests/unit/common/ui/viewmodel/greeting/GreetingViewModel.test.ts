import { expect, test } from "vitest";
import type { GreetingRepository } from "@shared/domain/repo/greeting/GreetingRepository";
import { ReadGreetingUseCase } from "@shared/domain/usecase/public/greeting/ReadGreetingUseCase";
import { LocalGreetingDataStore } from "@shared/infra/datastore/greeting/LocalGreetingDataStore";
import { GreetingViewModel } from "@shared/ui/viewmodel/greeting/GreetingViewModel";

const viewModelWith = (repository: GreetingRepository) => new GreetingViewModel(new ReadGreetingUseCase(repository));

test("it starts loading and then shows the greeting", async () => {
  const viewModel = viewModelWith(new LocalGreetingDataStore());
  expect(viewModel.stateFlow.getValue().isLoading).toBe(true);
  await viewModel.load();
  expect(viewModel.stateFlow.getValue()).toEqual({ title: "Hello World", isLoading: false });
});

test("a failure is told in words", async () => {
  const viewModel = viewModelWith({ read: () => Promise.reject(new Error("down")) });
  await viewModel.load();
  expect(viewModel.stateFlow.getValue()).toEqual({ title: "The API does not answer", isLoading: false });
});

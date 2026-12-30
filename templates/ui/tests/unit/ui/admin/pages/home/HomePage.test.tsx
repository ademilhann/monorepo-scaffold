import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";
import { ReadGreetingUseCase } from "@shared/domain/usecase/public/greeting/ReadGreetingUseCase";
import { LocalGreetingDataStore } from "@shared/infra/datastore/greeting/LocalGreetingDataStore";
import { GreetingViewModel } from "@shared/ui/viewmodel/greeting/GreetingViewModel";
import { HomePage } from "@ui/admin/pages/home/HomePage";

test("the greeting is the heading", async () => {
  const viewModel = new GreetingViewModel(new ReadGreetingUseCase(new LocalGreetingDataStore()));
  await viewModel.load();
  expect(renderToString(<HomePage viewModel={viewModel} />)).toContain("<h1>Hello World</h1>");
});

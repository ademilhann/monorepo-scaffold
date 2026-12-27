import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";
import { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";
import { LocalGreetingRepository } from "@shared/infra/greeting/LocalGreetingRepository";
import { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";
import { WebApp } from "../../../../src/ui/web/WebApp";

test("the greeting is the heading", async () => {
  const viewModel = new GreetingViewModel(new GreetUseCase(new LocalGreetingRepository()));
  await viewModel.load();
  expect(renderToString(<WebApp viewModel={viewModel} />)).toContain("<h1>Hello World</h1>");
});

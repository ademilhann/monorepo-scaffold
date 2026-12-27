import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";
import { LocalGreetingRepository } from "@shared/infra/greeting/LocalGreetingRepository";
import { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";
import { GreetingScreen } from "@ui/features/greeting/GreetingScreen";

test("the greeting appears once it is loaded", async () => {
  const viewModel = new GreetingViewModel(new GreetUseCase(new LocalGreetingRepository()));
  let screen: ReactTestRenderer | undefined;
  await act(async () => {
    screen = create(<GreetingScreen viewModel={viewModel} release="1.0.0" />);
  });
  await act(viewModel.load);
  expect(JSON.stringify(screen?.toJSON())).toContain("Hello World");
});

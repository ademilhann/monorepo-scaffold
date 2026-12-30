import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ReadGreetingUseCase } from "@shared/domain/usecase/public/greeting/ReadGreetingUseCase";
import { LocalGreetingDataStore } from "@shared/infra/datastore/greeting/LocalGreetingDataStore";
import { GreetingViewModel } from "@shared/ui/viewmodel/greeting/GreetingViewModel";
import { GreetingScreen } from "@ui/features/greeting/GreetingScreen";

test("the greeting appears once it is loaded", async () => {
  const viewModel = new GreetingViewModel(new ReadGreetingUseCase(new LocalGreetingDataStore()));
  let screen: ReactTestRenderer | undefined;
  await act(async () => {
    screen = create(<GreetingScreen viewModel={viewModel} release="1.0.0" />);
  });
  await act(() => viewModel.load());
  expect(JSON.stringify(screen?.toJSON())).toContain("Hello World");
});

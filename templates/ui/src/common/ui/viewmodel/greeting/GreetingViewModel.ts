import type { ReadGreetingUseCase } from "@shared/domain/usecase/public/greeting/ReadGreetingUseCase";
import { BaseViewModel } from "@shared/ui/viewmodel/BaseViewModel";
import {
  type GreetingActions,
  type GreetingViewState,
  initialGreetingViewState,
} from "@shared/ui/viewmodel/greeting/GreetingContract";

export class GreetingViewModel extends BaseViewModel<GreetingViewState> implements GreetingActions {
  readonly #readGreeting: ReadGreetingUseCase;

  constructor(readGreeting: ReadGreetingUseCase) {
    super(initialGreetingViewState);
    this.#readGreeting = readGreeting;
  }

  async load(): Promise<void> {
    try {
      const greeting = await this.#readGreeting.execute("");
      this.setState({ title: greeting.message, isLoading: false });
    } catch {
      this.setState({ title: "The API does not answer", isLoading: false });
    }
  }
}

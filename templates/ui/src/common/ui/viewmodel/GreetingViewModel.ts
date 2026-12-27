import { ViewModel } from "@shared/core/mvvm/ViewModel";
import type { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";

export type GreetingState = { readonly title: string; readonly isLoading: boolean };

export class GreetingViewModel extends ViewModel<GreetingState> {
  readonly #greet: GreetUseCase;

  constructor(greet: GreetUseCase) {
    super({ title: "…", isLoading: true });
    this.#greet = greet;
  }

  readonly load = async (): Promise<void> => {
    try {
      const greeting = await this.#greet.execute("");
      this.setState({ title: greeting.message, isLoading: false });
    } catch {
      this.setState({ title: "The API does not answer", isLoading: false });
    }
  };
}

import { MutableStateFlow, type StateFlow } from "@shared/core/concurrency/StateFlow";

export abstract class BaseViewModel<ViewState> {
  readonly #flow: MutableStateFlow<ViewState>;

  protected constructor(initial: ViewState) {
    this.#flow = new MutableStateFlow(initial);
  }

  get stateFlow(): StateFlow<ViewState> {
    return this.#flow;
  }

  protected setState(state: ViewState): void {
    this.#flow.emit(state);
  }
}

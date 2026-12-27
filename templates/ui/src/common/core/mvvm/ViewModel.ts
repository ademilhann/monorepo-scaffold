type Listener = () => void;

export abstract class ViewModel<State> {
  readonly #listeners = new Set<Listener>();
  #state: State;

  protected constructor(initial: State) {
    this.#state = initial;
  }

  readonly getState = (): State => this.#state;

  readonly subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  protected setState(state: State): void {
    this.#state = state;
    this.#listeners.forEach((listener) => listener());
  }
}

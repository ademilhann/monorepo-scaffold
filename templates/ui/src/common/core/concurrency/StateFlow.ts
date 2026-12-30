type Listener = () => void;

export interface StateFlow<Value> {
  readonly getValue: () => Value;
  readonly subscribe: (listener: Listener) => () => void;
}

export class MutableStateFlow<Value> implements StateFlow<Value> {
  readonly #listeners = new Set<Listener>();
  #value: Value;

  constructor(initial: Value) {
    this.#value = initial;
  }

  readonly getValue = (): Value => this.#value;

  readonly subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  emit(value: Value): void {
    this.#value = value;
    this.#listeners.forEach((listener) => listener());
  }
}

import type { Greeting, GreetingRepository } from "@shared/domain/greeting/Greeting";

export class GreetUseCase {
  readonly #repository: GreetingRepository;

  constructor(repository: GreetingRepository) {
    this.#repository = repository;
  }

  execute(name: string): Promise<Greeting> {
    return this.#repository.greet(name.trim());
  }
}

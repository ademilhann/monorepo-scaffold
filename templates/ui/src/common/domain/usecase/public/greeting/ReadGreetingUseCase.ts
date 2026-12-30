import type { Greeting } from "@shared/domain/model/greeting/Greeting";
import type { GreetingRepository } from "@shared/domain/repo/greeting/GreetingRepository";

export class ReadGreetingUseCase {
  readonly #repository: GreetingRepository;

  constructor(repository: GreetingRepository) {
    this.#repository = repository;
  }

  execute(name: string): Promise<Greeting> {
    return this.#repository.read(name.trim());
  }
}

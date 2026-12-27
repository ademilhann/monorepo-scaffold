import type { Greeting, GreetingService } from "../domain/Greeting.ts";

export class GreetingController {
  readonly #service: GreetingService;

  constructor(service: GreetingService) {
    this.#service = service;
  }

  greet = (query: URLSearchParams): Greeting => this.#service.greet(query.get("name") ?? "");
}

import type { ReadGreetingResponse } from "../dto/resp/ReadGreetingResponse.ts";
import type { GreetingManager } from "../manager/GreetingManager.ts";

export class GreetingController {
  readonly #manager: GreetingManager;

  constructor(manager: GreetingManager) {
    this.#manager = manager;
  }

  read = (query: URLSearchParams): ReadGreetingResponse => this.#manager.read(query.get("name") ?? "");
}

import type { GreetingQueryService } from "../../domain/service/GreetingQueryService.ts";
import { toReadGreetingResponse } from "../dto/converter/GreetingRespConverter.ts";
import type { ReadGreetingResponse } from "../dto/resp/ReadGreetingResponse.ts";

export class GreetingManager {
  readonly #greetings: GreetingQueryService;

  constructor(greetings: GreetingQueryService) {
    this.#greetings = greetings;
  }

  read(name: string): ReadGreetingResponse {
    return toReadGreetingResponse(this.#greetings.greet(name));
  }
}

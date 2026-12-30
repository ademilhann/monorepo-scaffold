import type { AudienceClient } from "../client/AudienceClient.ts";
import { Greeting } from "../Greeting.ts";
import { GreetingName } from "../GreetingName.ts";

export class GreetingQueryService {
  readonly #audience: AudienceClient;

  constructor(audience: AudienceClient) {
    this.#audience = audience;
  }

  greet(givenName: string): Greeting {
    const name = new GreetingName(givenName);
    return new Greeting(name.isEmpty ? new GreetingName(this.#audience.defaultName()) : name);
  }
}

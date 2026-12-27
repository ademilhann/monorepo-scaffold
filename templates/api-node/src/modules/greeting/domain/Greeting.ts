import { Fault } from "../../../tech/fault/Fault.ts";
import { cleanText } from "../../../tool/text/cleanText.ts";
import type { AudienceClient } from "./AudienceClient.ts";

export const MAX_NAME_LENGTH = 50;

export type Greeting = { readonly message: string };

export class GreetingService {
  readonly #audience: AudienceClient;

  constructor(audience: AudienceClient) {
    this.#audience = audience;
  }

  greet(givenName: string): Greeting {
    const name = cleanText(givenName) || this.#audience.defaultName();
    if ([...name].length > MAX_NAME_LENGTH) throw new Fault("greeting.name-too-long");
    return { message: `Hello ${name}` };
  }
}

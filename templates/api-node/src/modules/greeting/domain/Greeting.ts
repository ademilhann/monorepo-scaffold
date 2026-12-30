import type { GreetingName } from "./GreetingName.ts";

export class Greeting {
  readonly message: string;

  constructor(name: GreetingName) {
    this.message = `Hello ${name.value}`;
  }
}

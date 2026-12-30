import { Fault } from "../../../tech/fault/Fault.ts";
import { cleanText } from "../../../tool/text/cleanText.ts";

export const MAX_NAME_LENGTH = 50;

export class GreetingName {
  readonly value: string;

  constructor(text: string) {
    this.value = cleanText(text);
    if ([...this.value].length > MAX_NAME_LENGTH) throw new Fault("greeting.name-too-long");
  }

  get isEmpty(): boolean {
    return this.value === "";
  }
}

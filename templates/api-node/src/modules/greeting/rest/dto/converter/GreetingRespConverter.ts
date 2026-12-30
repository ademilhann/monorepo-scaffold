import type { Greeting } from "../../../domain/Greeting.ts";
import type { ReadGreetingResponse } from "../resp/ReadGreetingResponse.ts";

export const toReadGreetingResponse = ({ message }: Greeting): ReadGreetingResponse => ({ message });

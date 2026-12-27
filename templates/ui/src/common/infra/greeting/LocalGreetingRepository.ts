import type { Greeting, GreetingRepository } from "@shared/domain/greeting/Greeting";

export class LocalGreetingRepository implements GreetingRepository {
  async greet(name: string): Promise<Greeting> {
    return { message: `Hello ${name || "World"}` };
  }
}

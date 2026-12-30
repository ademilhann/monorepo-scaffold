import type { Greeting } from "@shared/domain/model/greeting/Greeting";
import type { GreetingRepository } from "@shared/domain/repo/greeting/GreetingRepository";

export class LocalGreetingDataStore implements GreetingRepository {
  async read(name: string): Promise<Greeting> {
    return { message: `Hello ${name || "World"}` };
  }
}

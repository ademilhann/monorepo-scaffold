import type { ApiClient } from "@shared/core/rest/ApiClient";
import type { Greeting } from "@shared/domain/model/greeting/Greeting";
import type { GreetingRepository } from "@shared/domain/repo/greeting/GreetingRepository";

export class GreetingDataStore implements GreetingRepository {
  readonly #api: ApiClient;

  constructor(api: ApiClient) {
    this.#api = api;
  }

  async read(name: string): Promise<Greeting> {
    return (await this.#api.get("/api/v1/greetings", { name })) as Greeting;
  }
}

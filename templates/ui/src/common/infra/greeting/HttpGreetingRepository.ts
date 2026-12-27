import type { Greeting, GreetingRepository } from "@shared/domain/greeting/Greeting";

type HttpResponse = { readonly ok: boolean; readonly status: number; json(): Promise<unknown> };
export type HttpGet = (url: string) => Promise<HttpResponse>;

export class HttpGreetingRepository implements GreetingRepository {
  readonly #apiUrl: string;
  readonly #get: HttpGet;

  constructor(apiUrl: string, get: HttpGet) {
    this.#apiUrl = apiUrl;
    this.#get = get;
  }

  async greet(name: string): Promise<Greeting> {
    const response = await this.#get(`${this.#apiUrl}/api/v1/greetings?name=${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`the API answered ${response.status}`);
    return (await response.json()) as Greeting;
  }
}

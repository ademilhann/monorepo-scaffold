import type { ApiClient, QueryParams } from "@shared/core/rest/ApiClient";

type HttpResponse = { readonly ok: boolean; readonly status: number; json(): Promise<unknown> };
export type HttpGet = (url: string) => Promise<HttpResponse>;

const queryOf = (params: QueryParams): string =>
  Object.entries(params)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");

export class HttpApiClient implements ApiClient {
  readonly #address: string;
  readonly #get: HttpGet;

  constructor(address: string, get: HttpGet) {
    this.#address = address;
    this.#get = get;
  }

  async get(path: string, params: QueryParams = {}): Promise<unknown> {
    const query = queryOf(params);
    const response = await this.#get(`${this.#address}${path}${query && `?${query}`}`);
    if (!response.ok) throw new Error(`the API answered ${response.status}`);
    return response.json();
  }
}

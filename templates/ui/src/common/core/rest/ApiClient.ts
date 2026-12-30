export type QueryParams = Readonly<Record<string, string>>;

export interface ApiClient {
  get(path: string, params?: QueryParams): Promise<unknown>;
}

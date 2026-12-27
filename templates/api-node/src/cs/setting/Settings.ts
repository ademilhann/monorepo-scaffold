const DEFAULT_PORT = 8080;

export type Settings = {
  readonly port: number;
  readonly corsOrigin: string;
  readonly version: string;
};

export const settingsFrom = (environment: Record<string, string | undefined>, version: string): Settings => ({
  port: Number(environment.PORT || DEFAULT_PORT),
  corsOrigin: environment.CORS_ORIGIN ?? "",
  version,
});

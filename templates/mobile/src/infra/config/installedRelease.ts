import Constants from "expo-constants";
import type { Release } from "@domain/release/Release";
import { otaVersion } from "@infra/config/otaVersion.json";

export const installedRelease = (): Release => ({
  version: Constants.expoConfig?.version ?? "unknown",
  updates: otaVersion,
});

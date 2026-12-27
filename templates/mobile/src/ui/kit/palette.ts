import { useColorScheme } from "react-native";

export type Palette = {
  readonly sky: string;
  readonly ink: string;
  readonly quiet: string;
  readonly ocean: string;
  readonly grid: string;
  readonly light: string;
};

const DAY: Palette = { sky: "#d7e9fb", ink: "#12294a", quiet: "#3f5878", ocean: "#2467d1", grid: "#8fbcf7", light: "#ffb51f" };
const NIGHT: Palette = { sky: "#0f2f45", ink: "#eefaff", quiet: "#a9cbd9", ocean: "#1c7c8c", grid: "#6fc0c9", light: "#ffcf66" };

export const usePalette = (): Palette => (useColorScheme() === "dark" ? NIGHT : DAY);

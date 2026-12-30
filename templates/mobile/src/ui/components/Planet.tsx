import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { Palette } from "@ui/theme/palette";

type Props = { readonly palette: Palette };

const RINGS = [0.96, 0.72, 0.38];
const SIZE = 1.9;
const VISIBLE = 0.32;

export const Planet = ({ palette }: Props) => {
  const { width, height } = useWindowDimensions();
  const size = Math.max(width, height * 0.6) * SIZE;
  return (
    <View style={[styles.horizon, { height: height * VISIBLE }]} aria-hidden>
      <View style={[styles.light, { backgroundColor: palette.light }]} />
      <View style={[styles.ocean, { width: size, height: size, borderRadius: size / 2, backgroundColor: palette.ocean }]}>
        {RINGS.map((share) => (
          <View
            key={share}
            style={[styles.ring, { width: size, height: size, borderRadius: size / 2, borderColor: palette.grid, transform: [{ scaleX: share }] }]}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  horizon: { alignItems: "center" },
  light: { position: "absolute", top: -56, right: "16%", width: 88, height: 88, borderRadius: 44 },
  ocean: { overflow: "hidden" },
  ring: { position: "absolute", borderWidth: 1 },
});

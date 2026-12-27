import { StyleSheet, Text, View } from "react-native";
import type { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";
import { Heading } from "@ui/kit/Heading";
import { usePalette } from "@ui/kit/palette";
import { Planet } from "@ui/kit/Planet";
import { useViewModel } from "@ui/kit/useViewModel";

type Props = { readonly viewModel: GreetingViewModel; readonly release: string };

export const GreetingScreen = ({ viewModel, release }: Props) => {
  const { title, isLoading } = useViewModel(viewModel);
  const palette = usePalette();
  return (
    <View style={[styles.screen, { backgroundColor: palette.sky }]} aria-busy={isLoading}>
      <View style={styles.greeting}>
        <Heading color={palette.ink}>{title}</Heading>
        <Text style={[styles.note, { color: palette.quiet }]}>MS Mobile {release} is running.</Text>
      </View>
      <Planet palette={palette} />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden" },
  greeting: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 24 },
  note: { fontSize: 18 },
});

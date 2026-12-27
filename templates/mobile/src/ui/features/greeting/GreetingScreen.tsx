import { StyleSheet, Text, View } from "react-native";
import type { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";
import { Heading } from "@ui/kit/Heading";
import { useViewModel } from "@ui/kit/useViewModel";

type Props = { readonly viewModel: GreetingViewModel; readonly release: string };

export const GreetingScreen = ({ viewModel, release }: Props) => {
  const { title, isLoading } = useViewModel(viewModel);
  return (
    <View style={styles.screen} aria-busy={isLoading}>
      <Heading>{title}</Heading>
      <Text>MS Mobile {release}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "white" },
});

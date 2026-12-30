import { StyleSheet, Text } from "react-native";

type Props = { readonly children: string; readonly color: string };

export const Heading = ({ children, color }: Props) => (
  <Text role="heading" style={[styles.heading, { color }]}>
    {children}
  </Text>
);

const styles = StyleSheet.create({
  heading: { fontSize: 76, lineHeight: 74, fontWeight: "800", letterSpacing: -3, textAlign: "center" },
});

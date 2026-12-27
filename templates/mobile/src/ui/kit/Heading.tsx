import { StyleSheet, Text } from "react-native";

type Props = { readonly children: string };

export const Heading = ({ children }: Props) => (
  <Text role="heading" style={styles.heading}>
    {children}
  </Text>
);

const styles = StyleSheet.create({ heading: { fontSize: 32, fontWeight: "600" } });

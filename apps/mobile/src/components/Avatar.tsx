import { Image } from "expo-image";
import { Text, View } from "react-native";
import { C, F } from "@/lib/theme";

export function Avatar({ uri, name, size = 44 }: { uri: string | null | undefined; name: string; size?: number }) {
  const r = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[r, { borderWidth: 2, borderColor: C.white }]} />;
  return (
    <View style={[r, { backgroundColor: C.surface2, borderWidth: 2, borderColor: C.white, alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ fontFamily: F.display, color: C.white, fontSize: size * 0.42 }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

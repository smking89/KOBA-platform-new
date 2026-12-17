import { Image, ImageBackground, StyleSheet, View } from "react-native";
import { C } from "@/lib/theme";

/**
 * KOBA's background on every screen: the navy glow picture with the diamonds pattern tiled over it
 * (the same two pictures as the website, apps/web/public/bg/bg-tall.webp + weave.png).
 */
export function Background() {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: C.navy }]} pointerEvents="none">
      <ImageBackground source={require("../../assets/bg-tall.webp")} resizeMode="cover" style={StyleSheet.absoluteFill}>
        <Image source={require("../../assets/diamonds.png")} resizeMode="repeat" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} />
      </ImageBackground>
    </View>
  );
}

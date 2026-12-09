import { ChakraPetch_600SemiBold, ChakraPetch_700Bold } from "@expo-google-fonts/chakra-petch";
import { LilitaOne_400Regular } from "@expo-google-fonts/lilita-one";
import { Roboto_400Regular, Roboto_500Medium, Roboto_700Bold } from "@expo-google-fonts/roboto";
import { useFonts } from "expo-font";
import { DarkTheme, SplashScreen, ThemeProvider } from "expo-router";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Background } from "@/components/Background";
import { AuthProvider, useAuth } from "@/lib/auth";
import { C } from "@/lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Every screen is see-through so the KOBA background (navy glow + diamonds) shows on all of them. */
const THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: "transparent", card: C.tabbar, primary: C.red, border: C.line } };

function Root() {
  const { ready } = useAuth();
  const [fonts] = useFonts({ ChakraPetch_600SemiBold, ChakraPetch_700Bold, LilitaOne_400Regular, Roboto_400Regular, Roboto_500Medium, Roboto_700Bold });
  const go = ready && fonts;
  useEffect(() => {
    if (go) SplashScreen.hideAsync().catch(() => {});
  }, [go]);
  if (!go) return null;
  return (
    <View style={{ flex: 1, backgroundColor: C.navy }}>
      <Background />
      <ThemeProvider value={THEME}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" }, animation: "slide_from_right" }} />
      </ThemeProvider>
    </View>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <Root />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

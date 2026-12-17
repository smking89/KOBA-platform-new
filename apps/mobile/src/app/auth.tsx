import { Redirect, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "@/lib/auth";

/**
 * The way back after Login with KOBA (koba://auth, or exp://<computer>/--/auth in Expo Go). Usually the sign-in
 * sheet catches it first. When Discord signs in through its own app, the player comes back here through Safari or
 * Chrome instead, so the code is read here, the sheet is closed, and the sign-in finishes.
 */
export default function AuthReturn() {
  const params = useLocalSearchParams();
  const { complete } = useAuth();
  const [done, setDone] = useState(!params.code && !params.error);

  useEffect(() => {
    if (done) return;
    WebBrowser.dismissAuthSession();
    complete(params).finally(() => setDone(true));
    // Runs once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (done) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color="#ffc531" size="large" />
    </View>
  );
}

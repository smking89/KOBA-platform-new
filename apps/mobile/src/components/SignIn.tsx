import { useState } from "react";
import { Image, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { Big, Button, Card, Note, P } from "./ui";

/** Shown wherever the player needs to be signed in. */
export function SignInCard({ why }: { why: string }) {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card style={{ alignItems: "center", paddingVertical: 24 }}>
      <Image source={require("../../assets/k-icon.png")} style={{ width: 64, height: 72 }} resizeMode="contain" />
      <Big size={28}>Sign in with KOBA</Big>
      <P muted center>{why}</P>
      <View style={{ alignSelf: "stretch", marginTop: 6 }}>
        <Button
          label="Sign in"
          busy={busy}
          onPress={async () => {
            setBusy(true);
            setErr(null);
            setErr(await signIn().catch(() => "Couldn't open the sign-in page."));
            setBusy(false);
          }}
        />
      </View>
      {err ? <P center>{err}</P> : null}
      <Note>You sign in on the KOBA site with Xbox, Discord or an email code. The app never sees your password.</Note>
    </Card>
  );
}

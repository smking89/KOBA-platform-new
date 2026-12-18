import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useAuth, type SignInProvider } from "@/lib/auth";
import { C, F } from "@/lib/theme";
import { Big, Card, Note, P } from "./ui";

/** Discord and Xbox logos as plain white marks (the same ones the Rivals app uses). */
const MARKS: Record<SignInProvider, string> = {
  discord:
    "M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z",
  xbox:
    "M4.102 21.033C6.211 22.881 8.977 24 12 24c3.026 0 5.789-1.119 7.902-2.967 1.877-1.912-4.316-8.709-7.902-11.417-3.582 2.708-9.779 9.505-7.898 11.417zm11.16-14.406c2.5 2.961 7.484 10.313 6.076 12.912C23.002 17.48 24 14.861 24 12.004c0-3.34-1.365-6.362-3.57-8.536 0 0-.027-.022-.082-.042-.063-.022-.152-.045-.281-.045-.592 0-1.985.434-4.805 3.246zM3.654 3.426c-.057.02-.082.041-.086.042C1.365 5.642 0 8.664 0 12.004c0 2.854.998 5.473 2.661 7.533-1.401-2.605 3.579-9.951 6.08-12.91-2.82-2.813-4.216-3.245-4.806-3.245-.131 0-.223.021-.281.046v-.002zM12 3.551S9.055 1.828 6.755 1.746c-.903-.033-1.454.295-1.521.339C7.379.646 9.659 0 11.984 0H12c2.334 0 4.605.646 6.766 2.085-.068-.046-.615-.372-1.52-.339C14.946 1.828 12 3.545 12 3.545v.006z",
};
const NAMES: Record<SignInProvider, string> = { discord: "Discord", xbox: "Xbox" };

/** Shown wherever the player needs to be signed in. Continue with Discord / Xbox, styled like the Rivals app. */
export function SignInCard({ why }: { why: string }) {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState<SignInProvider | "email" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = async (provider?: SignInProvider) => {
    setBusy(provider ?? "email");
    setErr(null);
    setErr(await signIn(provider).catch(() => "Couldn't open the sign-in page."));
    setBusy(null);
  };
  return (
    <Card style={{ alignItems: "center", paddingVertical: 24 }}>
      <Image source={require("../../assets/k-icon.png")} style={{ width: 64, height: 72 }} resizeMode="contain" />
      <Big size={28}>Sign in with KOBA</Big>
      <P muted center>{why}</P>
      <View style={{ alignSelf: "stretch", marginTop: 6, gap: 10 }}>
        {(["discord", "xbox"] as const).map((provider) => (
          <Pressable
            key={provider}
            onPress={() => go(provider)}
            disabled={Boolean(busy)}
            accessibilityRole="button"
            style={({ pressed }) => ({
              minHeight: 52,
              borderRadius: 999,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              backgroundColor: C.surface2,
              borderWidth: 1,
              borderColor: C.line,
              opacity: busy && busy !== provider ? 0.5 : pressed ? 0.8 : 1,
            })}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d={MARKS[provider]} fill="#ffffff" />
            </Svg>
            <Text style={{ fontFamily: F.textBold, fontSize: 16, color: C.white }}>{busy === provider ? "Opening…" : `Continue with ${NAMES[provider]}`}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => go()} disabled={Boolean(busy)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: "center", paddingVertical: 6, opacity: busy && busy !== "email" ? 0.5 : 1 }}>
          <Text style={{ fontFamily: F.textMedium, fontSize: 14, color: C.muted, textDecorationLine: "underline" }}>{busy === "email" ? "Opening…" : "Use an email code instead"}</Text>
        </Pressable>
      </View>
      {err ? <P center>{err}</P> : null}
      <Note>You sign in on the KOBA site. The app never sees your password.</Note>
    </Card>
  );
}

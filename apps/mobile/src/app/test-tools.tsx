// Astro test tools, the same as the KOBA Rivals app: only testers (KOBA staff and KOBA_TESTERS on the server) see
// this. Give yourself points, spins, boosts and shields, unlock every look, jump the streak to any day and claim
// today again. Changes are real on your KOBA account, so Rivals and the site show them too.
import { useState, type ReactNode } from "react";
import { Alert, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, Card, Label, Note, P, Screen } from "@/components/ui";
import { ApiFail, call, useApi } from "@/lib/api";
import { ASTRO_PATH, TZ, n, type Astro } from "@/lib/astro";
import { useAuth } from "@/lib/auth";
import { C, F } from "@/lib/theme";

export default function TestTools() {
  const { session, signOut } = useAuth();
  const gate = useApi<{ tester: boolean }>(session ? "/v1/me/astro/test" : null);
  const loaded = useApi<Astro>(session ? ASTRO_PATH : null);
  const [astro, setAstro] = useState<Astro | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const a = astro ?? loaded.data;

  async function run(tool: string, body: Record<string, unknown> = {}) {
    if (!session) return false;
    setErr("");
    setNote("");
    try {
      const r = await call<{ note?: string; astro: Astro }>(session.token, `/v1/me/astro/test/${tool}`, { method: "POST", body: { ...body, tz: TZ } });
      setAstro(r.astro);
      setNote(r.note ?? "Done.");
      return true;
    } catch (e) {
      if (e instanceof ApiFail && e.status === 401) void signOut();
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      return false;
    }
  }

  if (gate.data && !gate.data.tester) return <Screen title="Test tools" back><P center>Only tester accounts can use test tools.</P></Screen>;

  return (
    <Screen title="Test tools" back>
      <P muted center>Only tester accounts see this. Changes are real on your KOBA account.</P>
      {note ? <Text style={{ fontFamily: F.textMedium, color: C.green, textAlign: "center" }}>{note}</Text> : null}
      {err ? <P center>{err}</P> : null}

      <Card>
        <Label>Rewards</Label>
        <P>{n(a?.points ?? 0)} points · {a?.spins ?? 0} spins · {a?.boosts ?? 0} boosts · {a?.shields ?? 0} shields · {a?.owned.length ?? 0} looks</P>
        <Row>
          <Half><Button label="+1K points" look="gold" small onPress={() => run("points", { amount: 1000 })} /></Half>
          <Half><Button label="+5 spins" look="gold" small onPress={() => run("spins", { amount: 5 })} /></Half>
        </Row>
        <Row>
          <Half><Button label="+3 boosts" look="ghost" small onPress={() => run("boosts", { amount: 3 })} /></Half>
          <Half><Button label="+3 shields" look="ghost" small onPress={() => run("shields", { amount: 3 })} /></Half>
        </Row>
        <Button label="Unlock every look" look="go" small onPress={() => run("unlock-looks")} />
        <Button label="Open the wheel" look="ghost" small onPress={() => router.push("/astro")} />
        <Text
          onPress={() => Alert.alert("Reset rewards?", "Points, spins, boosts, shields and looks go back to nothing.", [{ text: "Cancel", style: "cancel" }, { text: "Reset", style: "destructive", onPress: () => void run("reset-rewards") }])}
          style={{ fontFamily: F.display, color: "#ff8f86", textAlign: "center", paddingVertical: 4 }}
        >
          Reset rewards
        </Text>
      </Card>

      <Card>
        <Label>Daily streak</Label>
        <P>Jump to a day: you land on it when you check in. 3, 7, 14 and 30 are milestones; 7, 14 and 30 give a free spin.</P>
        <Row>
          {[2, 6, 13, 29].map((d) => (
            <Half key={d}><Button label={String(d + 1)} look="ghost" small onPress={async () => { if (await run("streak", { days: d })) router.push("/astro"); }} /></Half>
          ))}
        </Row>
        <Row>
          <Half><Button label="Claim again" look="go" small onPress={async () => { if (await run("recheckin")) router.push("/astro"); }} /></Half>
          <Half><Button label="Clear" look="ghost" small onPress={() => run("streak", { days: 0 })} /></Half>
        </Row>
      </Card>
      <Note>Testers are KOBA staff and the accounts in KOBA_TESTERS on the KOBA server.</Note>
    </Screen>
  );
}

const Row = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", gap: 10 }}>{children}</View>;
const Half = ({ children }: { children: ReactNode }) => <View style={{ flex: 1 }}>{children}</View>;

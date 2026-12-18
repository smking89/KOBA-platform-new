import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { SignInCard } from "@/components/SignIn";
import { Big, Button, Card, Field, Label, Loading, P, Screen } from "@/components/ui";
import { call, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { C, F } from "@/lib/theme";
import type { ChatRow } from "@/lib/types";

export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

/** DM: KOBA direct messages, the same inbox as the KOBA site and the Rivals app (one central KOBA account). */
export default function Messages() {
  const { session } = useAuth();
  const list = useApi<{ chats: ChatRow[] }>(session ? "/v1/me/messages" : null, { every: 15_000 });
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!session) return <Screen title="DM"><SignInCard why="Sign in to DM other KOBA players. Your DMs are the same on the KOBA site and in Rivals." /></Screen>;

  async function start() {
    if (!session || !to.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const { id } = await call<{ id: string }>(session.token, "/v1/me/messages", { method: "POST", body: { to: to.trim() } });
      setTo("");
      router.push(`/chat/${id}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Try again.");
    }
    setBusy(false);
  }

  return (
    <Screen title="DM">
      <Card>
        <Label>New DM</Label>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Field style={{ flex: 1 }} value={to} onChangeText={setTo} placeholder="@name from their KOBA page" autoCapitalize="none" autoCorrect={false} onSubmitEditing={start} />
          <Button label="Start" small busy={busy} onPress={start} />
        </View>
        {msg ? <P muted>{msg}</P> : null}
      </Card>
      <Card style={{ gap: 0, paddingVertical: 8 }}>
        <Big size={24}>Inbox</Big>
        {list.loading && !list.data ? <Loading /> : null}
        {list.error ? <P>{list.error}</P> : null}
        {list.data?.chats.length === 0 ? <P muted>No DMs yet. Start one with a player&apos;s @name. DMs from the KOBA site and Rivals show here too.</P> : null}
        {list.data?.chats.map((c) => (
          <Pressable key={c.id} onPress={() => router.push(`/chat/${c.id}`)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", opacity: pressed ? 0.7 : 1 })}>
            <Avatar uri={c.with.avatar} name={c.with.name} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: c.unread ? F.textBold : F.textMedium, color: C.white, fontSize: 15 }} numberOfLines={1}>{c.with.name}</Text>
              <Text style={{ fontFamily: F.text, color: c.unread ? C.white : C.muted, fontSize: 13 }} numberOfLines={1}>
                {c.lastFromMe ? "You: " : ""}{c.preview}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 12 }}>{ago(c.lastAt)}</Text>
              {c.unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.red }} /> : null}
            </View>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

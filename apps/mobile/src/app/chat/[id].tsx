import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Avatar } from "@/components/Avatar";
import { Button, Field, Loading, Note, P } from "@/components/ui";
import { call, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { C, F } from "@/lib/theme";
import type { Chat } from "@/lib/types";

/** One chat. Refreshes every few seconds; opening it marks it read on every device. */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const chat = useApi<Chat>(session && id ? `/v1/me/messages/${encodeURIComponent(id)}` : null, { every: 4000 });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const count = chat.data?.messages.length ?? 0;
  useEffect(() => {
    setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
  }, [count]);

  async function send() {
    if (!session || !text.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await call(session.token, `/v1/me/messages/${encodeURIComponent(id)}`, { method: "POST", body: { text: text.trim() } });
      setText("");
      await chat.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not sent. Try again.");
    }
    setBusy(false);
  }

  const c = chat.data;
  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 10 }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <Svg width={28} height={28} viewBox="0 0 24 24"><Path d="M15 5 8 12l7 7" stroke={C.white} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
        </Pressable>
        {c ? <Avatar uri={c.with.avatar} name={c.with.name} size={36} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.display, color: C.white, fontSize: 18 }} numberOfLines={1}>{c?.with.name ?? ""}</Text>
          {c?.with.handle ? <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 12 }}>@{c.with.handle}</Text> : null}
        </View>
      </View>
      <ScrollView ref={scroller} contentContainerStyle={{ padding: 14, gap: 6 }} showsVerticalScrollIndicator={false}>
        {!c && chat.loading ? <Loading /> : null}
        {chat.error ? <P>{chat.error}</P> : null}
        {c?.messages.map((m) => (
          <View key={m.id} style={{ alignSelf: m.mine ? "flex-end" : "flex-start", maxWidth: "80%" }}>
            {m.unsent ? (
              <Text style={{ fontFamily: F.text, color: C.muted, fontStyle: "italic", fontSize: 13 }}>Message unsent</Text>
            ) : (
              <View style={{ backgroundColor: m.mine ? C.red : C.surface2, borderRadius: 18, borderBottomRightRadius: m.mine ? 4 : 18, borderBottomLeftRadius: m.mine ? 18 : 4, paddingHorizontal: 14, paddingVertical: 9, gap: 6 }}>
                {m.gif?.url ? <Image source={{ uri: m.gif.url }} style={{ width: 200, height: 200 * ((m.gif.height ?? 200) / (m.gif.width ?? 200)), borderRadius: 10 }} contentFit="cover" /> : null}
                {m.text ? <Text style={{ fontFamily: F.text, color: C.white, fontSize: 15, lineHeight: 20 }}>{m.text}</Text> : null}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
      {c && !c.canSend ? (
        <Note>{c.blockedByMe ? "You blocked this player." : "You can't message this player right now."}</Note>
      ) : (
        <View style={{ flexDirection: "row", gap: 8, padding: 10, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: C.tabbar, borderTopWidth: 1, borderTopColor: C.line }}>
          <Field style={{ flex: 1 }} value={text} onChangeText={setText} placeholder="Message" multiline maxLength={2000} />
          <Button label="Send" small busy={busy} onPress={send} />
        </View>
      )}
      {err ? <Note>{err}</Note> : null}
    </KeyboardAvoidingView>
  );
}

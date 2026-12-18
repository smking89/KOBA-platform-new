import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ServerCard } from "@/components/astro/ServerCard";
import { SignInCard } from "@/components/SignIn";
import { Loading, Note, P, Screen } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ServerCardInfo } from "@/lib/types";

/** Server cards for every KOBA server its owner shows in the app, busiest first. */
export default function Servers() {
  const { session } = useAuth();
  const list = useApi<{ servers: ServerCardInfo[] }>(session ? "/v1/servers" : null, { every: 60_000 });
  // Fresh every time the screen opens, so a removed server is gone straight away.
  const reloadList = list.reload;
  useFocusEffect(useCallback(() => void reloadList(), [reloadList]));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return (
    <Screen title="Servers" back>
      {!session ? <SignInCard why="Sign in to see KOBA servers." /> : null}
      {session && !list.data && !list.error ? <Loading /> : null}
      {list.error ? <P>{list.error}</P> : null}
      {list.data?.servers.length === 0 ? <P muted center>No servers to show yet.</P> : null}
      {list.data?.servers.map((s) => <ServerCard key={s.id} server={s} now={now} />)}
      <Note>Servers running KOBAbot. Owners choose whether theirs shows here.</Note>
    </Screen>
  );
}

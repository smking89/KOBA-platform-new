import Link from "next/link";
import { Icon } from "./Icon";

/** Switch between a game server's live console and its health charts. */
export function ServerTabs({
  guildId,
  serverId,
  on,
}: {
  guildId: string;
  serverId: string;
  on: "console" | "health";
}) {
  const tab = (
    id: "console" | "health",
    label: string,
    icon: "terminal" | "pulse",
  ) => (
    <Link
      href={`/dashboard/${guildId}/servers/${serverId}/${id}`}
      aria-current={on === id ? "page" : undefined}
      className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl font-bold ${on === id ? "border-2 border-white bg-surface text-white" : "text-muted"}`}
    >
      <Icon name={icon} size={20} /> {label}
    </Link>
  );
  return (
    <nav
      className="mb-4 flex gap-1 rounded-2xl border border-line bg-koba-black p-1"
      aria-label="Server tools"
    >
      {tab("console", "Live console", "terminal")}
      {tab("health", "Server health", "pulse")}
    </nav>
  );
}

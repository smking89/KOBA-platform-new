import {
  Campfire,
  CaretDown,
  GameController,
  DiceFive,
  ChartPieSlice,
  PokerChip,
  DotsNine,
  Cherries,
  Cards,
  Sword,
  Hash,
  Megaphone,
  SpeakerHigh,
  CloudArrowDown,
  CloudArrowUp,
  DotsThreeOutline,
  DownloadSimple,
  GearSix,
  Layout,
  Clock,
  XCircle,
  CaretLeft,
  CaretRight,
  Check,
  Coins,
  Crosshair,
  DeviceMobile,
  FirstAid,
  ForkKnife,
  Gear,
  Hammer,
  HardDrives,
  House,
  Lightning,
  MagnifyingGlass,
  Minus,
  Mountains,
  Package,
  Plus,
  Receipt,
  ShieldCheck,
  SignOut,
  Stack,
  Storefront,
  Tag,
  TShirt,
  Wall,
  Warning,
  X,
  Coin,
  TrendUp,
  Bomb,
  Sparkle,
  CastleTurret,
  FlagBanner,
  Scissors,
  Target,
  TreasureChest,
  ArrowsClockwise,
  Ticket,
  Trophy,
  Confetti,
  Question,
  Vault,
  Image as ImageIcon,
  ArrowCounterClockwise,
  Copy,
  Broadcast,
  PaintBrush,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { AmmoIcon, SkullIcon } from "./CustomIcons";

/** Every icon in KOBAbot. One set, one style. */
const ICONS = {
  home: House,
  shops: Storefront,
  money: Coins,
  servers: HardDrives,
  sales: Receipt,
  items: Package,
  warning: Warning,
  check: Check,
  plus: Plus,
  minus: Minus,
  close: X,
  next: CaretRight,
  back: CaretLeft,
  expand: CaretDown,
  search: MagnifyingGlass,
  logout: SignOut,
  tag: Tag,
  stack: Stack,
  mobile: DeviceMobile,
  safe: ShieldCheck,
  more: DotsThreeOutline,
  games: GameController,
  duel: Sword,
  dice: DiceFive,
  wheel: ChartPieSlice,
  roulette: PokerChip,
  plinko: DotsNine,
  slots: Cherries,
  cards: Cards,
  coin: Coin,
  crash: TrendUp,
  mines: Bomb,
  scratch: Sparkle,
  tower: CastleTurret,
  minefield: FlagBanner,
  defuse: Scissors,
  range: Target,
  lootbox: TreasureChest,
  itemspin: ArrowsClockwise,
  ticket: Ticket,
  jackpot: Trophy,
  raffle: Confetti,
  trivia: Question,
  heist: Vault,
  picture: ImageIcon,
  reset: ArrowCounterClockwise,
  copy: Copy,
  broadcast: Broadcast,
  style: PaintBrush,
  channel: Hash,
  voice: SpeakerHigh,
  announce: Megaphone,
  templates: Layout,
  backup: CloudArrowDown,
  upload: CloudArrowUp,
  download: DownloadSimple,
  settings: GearSix,
  clock: Clock,
  failed: XCircle,
  // Item categories
  weapons: Crosshair,
  ammo: AmmoIcon,
  attire: TShirt,
  construction: Wall,
  deployables: Campfire,
  tools: Hammer,
  medical: FirstAid,
  food: ForkKnife,
  resources: Mountains,
  components: Gear,
  electrical: Lightning,
  traps: SkullIcon,
  misc: Package,
} satisfies Record<string, PhosphorIcon | typeof SkullIcon>;

export type IconName = keyof typeof ICONS;

/**
 * Instagram-style icons: white outline normally; solid red when active. Only the glyph
 * changes colour: never put a red tile, frame or bar behind an icon.
 */
export function Icon({
  name,
  active = false,
  size = 24,
  className,
  label,
}: {
  name: IconName;
  active?: boolean;
  size?: number;
  className?: string;
  /** Screen-reader text. Leave out when the icon sits next to visible text. */
  label?: string;
}) {
  const C = ICONS[name];
  return (
    <C
      size={size}
      weight={active ? "fill" : "regular"}
      className={[active ? "text-koba-red" : "", className].filter(Boolean).join(" ") || undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    />
  );
}

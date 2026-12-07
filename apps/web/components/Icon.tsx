import {
  Campfire,
  CaretDown,
  Hash,
  Megaphone,
  SpeakerHigh,
  CloudArrowDown,
  CloudArrowUp,
  DotsThreeCircle,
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
  Hoodie,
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
  Skull,
  Stack,
  Storefront,
  Tag,
  Target,
  Wall,
  Warning,
  X,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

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
  more: DotsThreeCircle,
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
  ammo: Target,
  attire: Hoodie,
  construction: Wall,
  deployables: Campfire,
  tools: Hammer,
  medical: FirstAid,
  food: ForkKnife,
  resources: Mountains,
  components: Gear,
  electrical: Lightning,
  traps: Skull,
  misc: Package,
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof ICONS;

/**
 * Instagram-style icons: outline when inactive, solid (filled) when active.
 * Icons inherit the text colour, so they turn red with the text in active states.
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
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    />
  );
}

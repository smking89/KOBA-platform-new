// KOBAbot's own icons, for things Phosphor has no clear icon for (a Rust-style skull, ammo).
// 256×256 grid like Phosphor. `fill` = solid (active), `outline` = stroked (inactive).
// The web dashboard uses the same shapes in apps/web/components/CustomIcons.tsx.
const bullet = (x) => `M${x - 30} 232V114c0-44 30-84 30-84s30 40 30 84v118Z`;
const band = (x) => `M${x - 30} 146h60v12h-60Z`;

export const CUSTOM_ICONS = {
  // The K side of the KOBA coin (tails).
  k: {
    fill: `<path d="M52 28h44v84l82-84h56l-98 96 104 104h-58l-86-88v88H52Z"/>`,
  },
  skull: {
    fill: `<path fill-rule="evenodd" d="M128 20C68 20 28 62 28 116c0 32 14 58 42 72v24c0 12 10 22 22 22h72c12 0 22-10 22-22v-24c28-14 42-40 42-72 0-54-40-96-100-96ZM90 92a28 28 0 1 0 0 56 28 28 0 1 0 0-56Zm76 0a28 28 0 1 0 0 56 28 28 0 1 0 0-56ZM128 158l-16 28h32ZM98 200h12v34H98Zm24 0h12v34h-12Zm24 0h12v34h-12Z"/>`,
  },
  ammo: {
    fill: `<path fill-rule="evenodd" d="${bullet(84)}${band(84)}${bullet(172)}${band(172)}"/>`,
  },
};

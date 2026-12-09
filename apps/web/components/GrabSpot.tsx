import { Field } from "./Form";
import { Icon } from "./Icon";

/** Asks the console where an online player stands; the page comes back with the spot filled in. */
export function GrabSpot({ action, label = "Grab a spot from a player in game" }: { action: (fd: FormData) => Promise<void>; label?: string }) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 rounded-2xl border border-line p-3">
      <Field label={label} hint="They stand where the spot should be. KOBA asks the console where they are.">
        <input name="player" placeholder="Gamertag" className="field" autoComplete="off" />
      </Field>
      <button className="btn-ghost min-h-11">
        <Icon name="map" size={18} /> Grab spot
      </button>
    </form>
  );
}

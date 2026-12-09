import type { StaffMember } from "@kobabot/core";
import { PAY_TYPES, STAFF_ROLES } from "@kobabot/core";
import { Field } from "@/components/Form";
import { Select } from "@/components/Select";

/** Role, volunteer or paid, and pay: shared by the invite form and each member's edit form. */
export function StaffFields({ m, termsOk }: { m?: Pick<StaffMember, "role" | "paid" | "payType" | "rateCents" | "shiftHours" | "weeklyHours" | "note">; termsOk: boolean }) {
  const chip = "inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red";
  return (
    <>
      <div className="space-y-1.5">
        <p className="text-sm font-semibold">Role</p>
        <div className="flex flex-wrap gap-2">
          {STAFF_ROLES.map((r) => (
            <label key={r.id} className="cursor-pointer">
              <input type="radio" name="role" value={r.id} defaultChecked={(m?.role ?? "moderator") === r.id} className="peer sr-only" />
              <span className={chip}>{r.label}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-semibold">Volunteer or paid</p>
        <div className="flex flex-wrap gap-2">
          <label className="cursor-pointer">
            <input type="radio" name="paid" value="volunteer" defaultChecked={!m?.paid} className="peer sr-only" />
            <span className={chip}>Volunteer</span>
          </label>
          <label className={termsOk ? "cursor-pointer" : "cursor-not-allowed opacity-50"}>
            <input type="radio" name="paid" value="paid" defaultChecked={!!m?.paid} disabled={!termsOk} className="peer sr-only" />
            <span className={chip}>Paid</span>
          </label>
        </div>
        {!termsOk ? <p className="text-xs text-muted">Accept the staff pay terms above to add paid staff.</p> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pay type" hint="Used only for paid staff.">
          <Select name="payType" defaultValue={m?.payType ?? "hourly"} className="field">
            {PAY_TYPES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}: {p.hint}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Rate" hint="Per hour, or per week for weekly pay.">
          <input name="rate" inputMode="decimal" defaultValue={m?.rateCents ? (m.rateCents / 100).toFixed(2) : ""} placeholder="10.00" className="field" />
        </Field>
        <Field label="Hours per shift" hint="KOBAbot clocks them out when the shift is up.">
          <input name="shiftHours" type="number" step="0.5" min={0.5} max={24} defaultValue={m?.shiftHours ?? 4} className="field" />
        </Field>
        <Field label="Hours expected a week" hint="Shown to them. 0 = none.">
          <input name="weeklyHours" type="number" step="0.5" min={0} max={168} defaultValue={m?.weeklyHours ?? 0} className="field" />
        </Field>
      </div>
      <Field label="Note (only you see it)">
        <input name="note" maxLength={300} defaultValue={m?.note ?? ""} className="field" />
      </Field>
    </>
  );
}

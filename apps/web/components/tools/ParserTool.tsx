"use client";
import { useMemo, useRef, useState } from "react";
import { FIELD_NAME, buildParser, runParser, type FieldKind, type ParserField } from "@kobabot/core/tools";
import { Icon } from "../Icon";
import { CopyButton } from "./CopyButton";
import { Select } from "@/components/Select";

const KINDS: { kind: FieldKind; label: string }[] = [
  { kind: "name", label: "Gamertag or name" },
  { kind: "number", label: "Number" },
  { kind: "word", label: "One word" },
  { kind: "text", label: "Rest of the line" },
];

/** Paste a console line, mark the parts that change, get a pattern with named fields. */
export function ParserTool() {
  const [sample, setSample] = useState("PlayerOne was killed by BadGuy using rifle.ak");
  const [fields, setFields] = useState<ParserField[]>([]);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FieldKind>("name");
  const [tests, setTests] = useState("Some Guy was killed by Other using bow.hunting\nSomething else happened");
  const [msg, setMsg] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const { pattern, error } = useMemo(() => buildParser(sample, fields), [sample, fields]);
  const lines = tests.split("\n").filter((l) => l.trim());
  const results = useMemo(() => (pattern ? runParser(pattern, lines) : []), [pattern, tests]); // eslint-disable-line react-hooks/exhaustive-deps

  const mark = () => {
    const el = ref.current;
    const start = el?.selectionStart ?? 0;
    const end = el?.selectionEnd ?? 0;
    if (end <= start) return setMsg("Select part of the line first.");
    const n = name.trim() || `field${fields.length + 1}`;
    if (!FIELD_NAME.test(n)) return setMsg("Field names use letters, digits and _, starting with a letter.");
    if (fields.some((f) => f.name === n)) return setMsg(`There is already a field called ${n}.`);
    if (fields.some((f) => start < f.end && end > f.start)) return setMsg("That overlaps another field.");
    setFields([...fields, { start, end, name: n, kind }]);
    setName("");
    setMsg("");
  };

  const sorted = [...fields].sort((a, b) => a.start - b.start);
  const parts: { text: string; field?: ParserField }[] = [];
  let at = 0;
  for (const f of sorted) {
    if (f.start > at) parts.push({ text: sample.slice(at, f.start) });
    parts.push({ text: sample.slice(f.start, f.end), field: f });
    at = f.end;
  }
  if (at < sample.length) parts.push({ text: sample.slice(at) });
  const exported = pattern ? JSON.stringify({ pattern, fields: sorted.map((f) => ({ name: f.name, kind: f.kind })) }, null, 2) : "";

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="font-display text-lg font-bold">1. Paste a line from your console</h2>
        <input
          ref={ref}
          value={sample}
          onChange={(e) => {
            setSample(e.target.value);
            setFields([]);
          }}
          aria-label="Sample console line"
          className="field font-mono text-sm"
        />
        <h2 className="font-display text-lg font-bold">2. Select a part that changes and name it</h2>
        <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="victim" aria-label="Field name" className="field" />
          <Select value={kind} onChange={(e) => setKind(e.target.value as FieldKind)} aria-label="Field type" className="field">
            {KINDS.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </Select>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={mark} className="btn-primary inline-flex items-center gap-2">
            <Icon name="tag" size={18} /> Mark field
          </button>
        </div>
        {msg ? <p className="text-sm text-koba-gold">{msg}</p> : null}
        <p className="rounded-xl bg-black/40 p-3 font-mono text-sm break-all">
          {parts.map((p, i) =>
            p.field ? (
              <button key={i} type="button" onClick={() => setFields(fields.filter((f) => f !== p.field))} title="Remove field" className="rounded border border-koba-gold px-1 text-koba-gold">
                {p.text}
                <span className="ml-1 text-[10px] uppercase">{p.field.name}</span>
              </button>
            ) : (
              <span key={i}>{p.text}</span>
            ),
          )}
        </p>
      </section>
      <section className="card space-y-3">
        <h2 className="font-display text-lg font-bold">3. Pattern</h2>
        {error ? <p className="text-sm text-koba-gold">{error}</p> : null}
        <pre className="overflow-auto rounded-xl bg-black/40 p-3 text-xs whitespace-pre-wrap">{pattern}</pre>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={pattern} label="Copy pattern" />
          <CopyButton text={exported} label="Copy as JSON" className="btn-ghost" />
        </div>
      </section>
      <section className="card space-y-3">
        <h2 className="font-display text-lg font-bold">4. Test it on more lines</h2>
        <textarea value={tests} onChange={(e) => setTests(e.target.value)} rows={4} aria-label="Lines to test" className="field font-mono text-sm" />
        <ul className="space-y-2 text-sm">
          {lines.map((l, i) => (
            <li key={i} className="flex gap-2">
              <Icon name={results[i] ? "check" : "close"} size={16} className={`mt-0.5 shrink-0 ${results[i] ? "text-koba-green" : "text-muted"}`} />
              <span className="min-w-0">
                <span className="block truncate font-mono text-xs text-muted">{l}</span>
                {results[i] ? (
                  <span className="flex flex-wrap gap-x-3">
                    {Object.entries(results[i]!).map(([k, val]) => (
                      <span key={k}>
                        <b className="text-koba-gold">{k}</b> {val}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-muted">No match</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

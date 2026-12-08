"use client";
import { useEffect, useState } from "react";

/** Hidden input with the browser's offset from UTC in minutes (as Date.getTimezoneOffset gives it). */
export function TzOffsetInput() {
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(new Date().getTimezoneOffset()), []);
  return <input type="hidden" name="tzOffset" value={offset} />;
}

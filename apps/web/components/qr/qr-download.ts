"use client";
import { useEffect, useState } from "react";

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadQrSvg(svg: string, base: string) {
  save(new Blob([svg], { type: "image/svg+xml" }), `${base}.svg`);
}

/** Draws the SVG on a canvas 1200 pixels wide and saves a PNG. */
export async function downloadQrPng(svg: string, base: string, width = 1200) {
  const img = new Image();
  img.decoding = "async";
  img.src = svgDataUrl(svg);
  await img.decode();
  const ratio = img.naturalHeight / img.naturalWidth || 1;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round(width * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (blob) save(blob, `${base}.png`);
}

/** The KOBA K badge as a data URL, so it can sit inside the SVG (an SVG drawn as a picture can't load files). */
export function useKobaLogo(): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/brand/k-badge.png")
      .then((r) => r.blob())
      .then(
        (b) =>
          new Promise<string>((res) => {
            const fr = new FileReader();
            fr.onload = () => res(String(fr.result));
            fr.readAsDataURL(b);
          }),
      )
      .then((d) => alive && setHref(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return href;
}

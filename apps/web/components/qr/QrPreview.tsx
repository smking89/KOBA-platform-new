"use client";
import { useMemo } from "react";
import { type QrDesign, renderQrSvg } from "@kobabot/core/qr-design";
import { Icon } from "@/components/Icon";
import { downloadQrPng, downloadQrSvg, svgDataUrl, useKobaLogo } from "./qr-download";

/** A saved code's picture with PNG and SVG downloads. */
export function QrPreview({ payload, design, logoImage, fileName }: { payload: string; design: QrDesign; logoImage: string | null; fileName: string }) {
  const koba = useKobaLogo();
  const svg = useMemo(() => {
    try {
      return renderQrSvg(payload, design, { logoHref: design.logo === "koba" ? koba : logoImage });
    } catch {
      return null;
    }
  }, [payload, design, koba, logoImage]);
  if (!svg) return null;
  return (
    <div className="space-y-2">
      <img src={svgDataUrl(svg)} alt="QR code" className="w-full rounded-xl" />
      <div className="flex gap-2">
        <button type="button" className="btn-ghost min-h-10 flex-1 text-sm" onClick={() => void downloadQrPng(svg, fileName)}>
          <Icon name="download" size={16} /> PNG
        </button>
        <button type="button" className="btn-ghost min-h-10 flex-1 text-sm" onClick={() => downloadQrSvg(svg, fileName)}>
          SVG
        </button>
      </div>
    </div>
  );
}

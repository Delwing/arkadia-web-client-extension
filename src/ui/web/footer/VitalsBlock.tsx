import type { CSSProperties } from "react";
import type { FooterVitalsBlock } from "@shared/footerLayoutTypes";
import ImproveBar from "./ImproveBar";
import Vitals from "./Vitals";

/** The layout's vitals block: the vitals, `perRow` to a line, with Postępy as a bar under them when asked. */
export default function VitalsBlock({ block }: { block: FooterVitalsBlock }) {
  const row = (
    <div
      id="char-state-vitals"
      className={`status-vitals${block.perRow ? " status-vitals--grid" : ""}`}
      style={block.perRow ? ({ "--vitals-per-row": block.perRow } as CSSProperties) : undefined}
    >
      <Vitals withoutImprove={block.improveBar} />
    </div>
  );
  if (!block.improveBar) return row;
  return (
    <div className="footer-vitals">
      {row}
      <ImproveBar />
    </div>
  );
}

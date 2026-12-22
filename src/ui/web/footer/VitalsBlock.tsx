import { useRef, type CSSProperties } from "react";
import type { FooterVitalsBlock } from "@shared/footerLayoutTypes";
import ImproveBar from "./ImproveBar";
import Vitals from "./Vitals";
import { useFittedColumns } from "./useFittedColumns";

/** The layout's vitals block: the vitals, `perRow` to a line (fewer where they do not fit), with Postępy as a bar under them when asked. */
export default function VitalsBlock({ block }: { block: FooterVitalsBlock }) {
  const rowRef = useRef<HTMLDivElement>(null);
  useFittedColumns(rowRef, block.perRow);
  const row = (
    <div
      ref={rowRef}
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

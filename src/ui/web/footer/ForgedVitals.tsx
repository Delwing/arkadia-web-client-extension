import type { FooterVitalsBlock } from "@shared/footerLayoutTypes";
import VitalGems from "./VitalGems";
import VitalsBlock from "./VitalsBlock";
import { useVitalsSettings } from "./vitalsSettings";

/** Kafelki are the plate's stone gems; the other modes (Tryb stopki) the shared vitals, forged by footer.css. */
export default function ForgedVitals({ block }: { block: FooterVitalsBlock }) {
  const { mode } = useVitalsSettings();
  return mode === 4 ? <VitalGems block={block} /> : <VitalsBlock block={block} />;
}

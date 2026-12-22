import type { CSSProperties } from 'react';
import type { FooterVitalsBlock } from '@shared/footerLayoutTypes';
import { useCharForm, useCharState } from '@web-ui/footer/charStateStore.ts';
import { PREVIEW_CHAR_STATE, useFooterPreview } from '@web-ui/footer/layout/previewContext.ts';
import { VitalIcon } from './vitalIcons';
import { DEFAULT_VITAL_ORDER, readVital, type VitalKey } from './vitalsModel';
import { useVitalsSettings } from './vitalsSettings';

/** Each gem's name (as BarOrderSettings lists them) and stone colour. */
const GEMS: Record<VitalKey, { name: string; hue: string }> = {
    hp: { name: 'HP', hue: '--blood' },
    fatigue: { name: 'Zmęczenie', hue: '--slate' },
    stuffed: { name: 'Głód', hue: '--amber' },
    encumbrance: { name: 'Obciążenie', hue: '--rust' },
    soaked: { name: 'Pragnienie', hue: '--steel' },
    mana: { name: 'Mana', hue: '--mana' },
    improve: { name: 'Postęp', hue: '--gold' },
    form: { name: 'Forma', hue: '--moss' },
    intox: { name: 'Upojenie', hue: '--wine' },
    headache: { name: 'Kac', hue: '--ash' },
    panic: { name: 'Panika', hue: '--panic' },
};

/** The player's order, then whatever it does not mention: a gem is never left out. */
function gemOrder(order: string[]): VitalKey[] {
    const picked = order.filter((key): key is VitalKey => key in GEMS);
    return [...new Set([...picked, ...DEFAULT_VITAL_ORDER])];
}

/**
 * The vitals block as stone gems: the Kuźnia theme's Kafelki. Every vital the
 * game has reported has its gem, resting or not, in the player's order:
 * `perRow` to a line, else as many as fit with their names whole. With
 * `improveBar` Postępy is the bar under the gems rather than one of them.
 */
export default function VitalGems({ block }: { block: FooterVitalsBlock }) {
    const { order } = useVitalsSettings();
    // The session's merged Char.State, so gems drawn afresh (a layout switch)
    // show what is known at once.
    // The layout editor's preview shows every gem, as the game might.
    const preview = useFooterPreview();
    const live = useCharState();
    const state = preview ? { ...PREVIEW_CHAR_STATE, ...live } : live;
    const liveForm = useCharForm();
    const charForm = preview ? 1 : liveForm;

    const improveBar = block.improveBar === true;
    // Hide only gems with no GMCP data yet, and "form" when the character has
    // no fighting form at all (N/A).
    const shown = gemOrder(order).filter((key) => {
        if (improveBar && key === 'improve') return false;
        if (typeof state[key] !== 'number') return false;
        return !(key === 'form' && state.form === 0 && (charForm ?? 0) === 0);
    });
    // The bar stays hidden until char.state provides a value.
    const improve = improveBar && typeof state.improve === 'number' ? readVital('improve', state.improve) : null;
    /** The most gems a line can hold; the stylesheet sizes the block by it. */
    const perLine = block.perRow ? Math.min(block.perRow, shown.length) : shown.length;

    return (
        <div className="footer-vitals" style={{ '--gems-per-line': Math.max(1, perLine) } as CSSProperties}>
            <div className={`gems${block.perRow ? ' gems--per-row' : ''}`} id="alt-gems">
                {shown.map((key) => {
                    const { value, max, level, alert } = readVital(key, state[key] as number);
                    const className = ['gem',
                        level === 'warning' && 'lvl-warn',
                        level === 'danger' && 'lvl-danger',
                        // At the opposite extreme from where it rests (fully
                        // encumbered, starving, etc.) — this is what pulses.
                        alert && 'highlight',
                    ].filter(Boolean).join(' ');

                    const style = {
                        '--hue': `var(${GEMS[key].hue})`,
                        '--fill': `${Math.round((value / max) * 100)}%`,
                    } as CSSProperties;

                    return (
                        <div key={key} className={className} style={style} data-vital={key}>
                            <span className="stone" />
                            <span className="label">
                                <span className="v">{value}/{max}</span>
                                <span className="line">
                                    <span className="niche">
                                        <VitalIcon vital={key} />
                                    </span>
                                    <span className="name">{GEMS[key].name}</span>
                                </span>
                            </span>
                        </div>
                    );
                })}
            </div>
            {improve && (
                // A thin segmented bar as wide as the gems — one tick per point,
                // WoW exp-bar style.
                <div
                    className="improve-bar"
                    style={{ '--hue': `var(${GEMS.improve.hue})` } as CSSProperties}
                    title={`${GEMS.improve.name} ${improve.value}/${improve.max}`}
                >
                    <span className="improve-label">
                        <VitalIcon vital="improve" />
                        Postępy
                    </span>
                    <span className="improve-track">
                        {Array.from({ length: improve.max }, (_, i) => (
                            <span key={i} className={'improve-seg' + (i < improve.value ? ' on' : '')} />
                        ))}
                    </span>
                    <span className="improve-value">{improve.value}/{improve.max}</span>
                </div>
            )}
        </div>
    );
}

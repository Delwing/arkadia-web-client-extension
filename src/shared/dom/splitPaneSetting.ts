/**
 * Whether scrolled-up views draw the split pane (the line and the newest lines
 * under it): the player's `splitViewEnabled` UI setting, pushed in by the UI
 * when it applies its settings. Kept here because every scrollback host needs
 * it, the plugin one in `@shared` included, and must follow a change at once.
 *
 * It only decides about drawing. A view scrolled up with the pane off is still
 * "in split view" for `splitViewController`: auto-scroll and trimming pause.
 */
let enabled = true;
const listeners = new Set<() => void>();

export function isSplitPaneEnabled(): boolean {
    return enabled;
}

export function setSplitPaneEnabled(value: boolean): void {
    if (value === enabled) return;
    enabled = value;
    for (const listener of [...listeners]) listener();
}

/** Called after each change; returns the unsubscribe function. */
export function onSplitPaneEnabledChange(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useBackLayer } from '@web-ui/backNavigation.ts';
import type { CommandListItem } from '@web/buttonSettings.ts';

interface Props {
    anchor: HTMLButtonElement;
    items: CommandListItem[];
    closeOnSelect: boolean;
    onSelect: (command: string) => void;
    onClose: () => void;
}

// Keep the scrollable menu outside the draggable pad, which captures touch moves.
export default function MobileCommandList({ anchor, items, closeOnSelect, onSelect, onClose }: Props) {
    const menu = useRef<HTMLDivElement>(null);
    useBackLayer(true, onClose);

    const positionMenu = useCallback(() => {
        const panel = menu.current;
        const pad = anchor.parentElement?.getBoundingClientRect();
        if (!panel || !pad) return;
        const button = anchor.getBoundingClientRect();
        const gap = 6;
        const width = panel.offsetWidth;
        const rightSpace = window.innerWidth - pad.right;
        const left = pad.left > rightSpace ? pad.left - width - gap : pad.right + gap;
        panel.style.left = `${Math.max(gap, Math.min(left, window.innerWidth - width - gap))}px`;
        panel.style.maxHeight = '';
        let top = button.top;
        // A second tap must always dismiss the menu, even with very wide labels.
        if (Math.max(pad.left, rightSpace) < width + 2 * gap) {
            const below = window.innerHeight - button.bottom;
            const available = Math.max(button.top, below) - 2 * gap;
            panel.style.maxHeight = `${Math.min(panel.offsetHeight, available)}px`;
            top = below >= button.top ? button.bottom + gap : button.top - panel.offsetHeight - gap;
        }
        panel.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - panel.offsetHeight - gap))}px`;
    }, [anchor]);

    useLayoutEffect(() => {
        positionMenu();
        const initialWidth = window.innerWidth;
        const resize = () => {
            // The soft keyboard can change the viewport height as the menu opens.
            if (window.innerWidth === initialWidth) positionMenu();
            else onClose();
        };
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
    }, [positionMenu, items, onClose]);

    useEffect(() => {
        const outside = (e: PointerEvent) => {
            const target = e.target as Node;
            if (!menu.current?.contains(target) && !anchor.contains(target)) onClose();
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('keydown', escape);
        };
    }, [anchor, onClose]);

    return (
        <div ref={menu} className="popup-popover popup-menu mobile-command-list">
            {items.length === 0 && <span className="popup-menu__item">Brak komend</span>}
            {items.map(({ label, command }, index) => (
                <button key={index} type="button" className="popup-menu__item" onClick={() => {
                    if (closeOnSelect) onClose();
                    onSelect(command);
                }}>
                    {label || command}
                </button>
            ))}
        </div>
    );
}

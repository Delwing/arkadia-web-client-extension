import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { characterStorage } from "@modules/core/storage";
import type { HerbBagState, HerbBagsState, HerbGiveTarget, HerbMoveOptions } from "@client/types/herbs";
import { normalizeHerbBagsState } from "@client/types/herbs";
import { openHerbContextMenu } from "@web/gameContextMenus.ts";
import loadHerbs, { type HerbsData } from "@client/scripts/herbsLoader";
import eventBus from "@modules/core/eventBus";
import { hideContextMenu } from "@web/contextMenu";
import { getHerbManager } from "@modules/core/herbManagerProvider";
import { DockablePopupWrapper } from "../layout/components/DockablePopupWrapper";
import { useLayoutManagerOptional } from "../layout/hooks/useLayoutManager";
import { usePopup } from "../hooks/usePopup";
import { usePopupSetting } from "../hooks/usePopupSetting";
import { Square, SquareCheck, SquareMinus } from 'lucide-react';
import { HeaderButton, Segmented } from '@web-ui/primitives';
import { HerbCopyButton, HerbEffectsView, HerbFilterBar, HerbListView } from "./HerbViews";
import {
    formatHerbInventory,
    herbTotals,
    herbCatalogIds,
    isHerbFilterActive,
    matchesHerbFilter,
    type HerbCopyFormat,
    type HerbFilter,
    type HerbWindowMode,
} from "./herbInventory";

import { HerbQueues } from './HerbQueues';

const POPUP_ID = 'popup:herb';

const MODE_OPTIONS: { value: HerbWindowMode; label: string }[] = [
    { value: 'bags', label: 'Woreczki' },
    { value: 'list', label: 'Lista' },
    { value: 'effects', label: 'Efekty' },
    { value: 'catalog', label: 'Katalog' },
    { value: 'queues', label: 'Kolejki' },
];

const EMPTY_FILTER: HerbFilter = { query: '', group: null };

const NO_STACKS: ReadonlySet<string> = new Set();

type ListSort = { key: 'name' | 'count'; dir: 1 | -1 };

type HerbCounts = HerbBagsState | undefined;

interface HerbStack {
    instanceId: string;
    herbId: string;
    count: number;
    isSplit?: boolean;
}

interface HerbBag {
    bagNumber: number;
    items: HerbStack[];
    condition?: number;
}

interface DragRef {
    bagNumber: number;
    stackId: string;
}

interface DragPayload {
    stacks: DragRef[];
}

const parseDragPayload = (event: React.DragEvent): DragRef[] => {
    const raw = event.dataTransfer.getData("application/json") || event.dataTransfer.getData("text/plain");
    if (!raw) {
        return [];
    }
    try {
        const payload = JSON.parse(raw) as DragPayload;
        return Array.isArray(payload.stacks)
            ? payload.stacks.filter(ref => typeof ref?.bagNumber === "number" && typeof ref?.stackId === "string")
            : [];
    } catch {
        return [];
    }
};

interface GiveBasketItem {
    instanceId: string;
    herbId: string;
    count: number;
    fromBag: number;
}

type HerbPillStyle = React.CSSProperties & {
    ["--herb-pill-bg"]?: string;
    ["--herb-pill-bg-hover"]?: string;
    ["--herb-pill-border"]?: string;
    ["--herb-pill-border-hover"]?: string;
    ["--herb-pill-bg-split"]?: string;
    ["--herb-pill-border-split"]?: string;
    ["--herb-pill-text"]?: string;
};

const herbStyleCache = new Map<string, HerbPillStyle>();

const stripMudletColors = (text: string): string => text.replace(/<[a-zA-Z_]+>/g, '');

const getConditionVariant = (value: number): "good" | "warn" | "bad" => {
    if (value >= 4) {
        return "good";
    }
    if (value === 3) {
        return "warn";
    }
    return "bad";
};

// Stacks keep their instance ids across rebuilds (same bag, same herb), so a
// count refresh landing mid-drag doesn't point the dragged id at another stack.
const buildBags = (source: HerbCounts, allocateId: () => string, previous: HerbBag[] = []): HerbBag[] => {
    if (!source) {
        return [];
    }
    const previousIds = new Map<string, string>();
    previous.forEach(bag => bag.items.forEach(item => {
        const key = `${bag.bagNumber}:${item.herbId}`;
        if (!item.isSplit || !previousIds.has(key)) {
            previousIds.set(key, item.instanceId);
        }
    }));
    const entries = Object.entries(source);
    return entries
        .map(([key, contents]) => {
            const bagNumber = Number(key);
            if (!Number.isFinite(bagNumber)) {
                return null;
            }
            const bagState = contents as HerbBagState | undefined;
            const herbs = bagState?.herbs ?? {};
            const items: HerbStack[] = Object.entries(herbs)
                .filter(([, count]) => typeof count === "number" && count > 0)
                .map(([herbId, count]) => ({
                    herbId,
                    count,
                    instanceId: previousIds.get(`${bagNumber}:${herbId}`) ?? allocateId(),
                }))
                .sort((a, b) => a.herbId.localeCompare(b.herbId));
            const condition = typeof bagState?.condition === "number" ? bagState.condition : undefined;
            return { bagNumber, items, condition } as HerbBag;
        })
        .filter((bag): bag is HerbBag => !!bag)
        .sort((a, b) => a.bagNumber - b.bagNumber);
};

const sortItems = (items: HerbStack[]): HerbStack[] => {
    const next = items.slice();
    next.sort((a, b) => {
        const byHerb = a.herbId.localeCompare(b.herbId);
        if (byHerb !== 0) {
            return byHerb;
        }
        return a.instanceId.localeCompare(b.instanceId);
    });
    return next;
};

const ensureBag = (bags: HerbBag[], bagNumber: number): HerbBag => {
    let bag = bags.find(b => b.bagNumber === bagNumber);
    if (!bag) {
        bag = { bagNumber, items: [] };
        bags.push(bag);
        bags.sort((a, b) => a.bagNumber - b.bagNumber);
    }
    return bag;
};

const moveLocally = (
    current: HerbBag[],
    fromBag: number,
    stackId: string,
    toBag: number,
    allocateId: () => string,
): { next: HerbBag[]; moved: HerbStack } | null => {
    const cloned = current.map(b => ({
        bagNumber: b.bagNumber,
        items: b.items.map(item => ({ ...item })),
        condition: b.condition,
    }));
    const source = cloned.find(b => b.bagNumber === fromBag);
    if (!source) {
        return null;
    }
    const index = source.items.findIndex(item => item.instanceId === stackId);
    if (index === -1) {
        return null;
    }
    const [stack] = source.items.splice(index, 1);
    if (!stack) {
        return null;
    }
    const moved: HerbStack = { ...stack, isSplit: false, instanceId: allocateId() };
    source.items = sortItems(source.items);
    const target = ensureBag(cloned, toBag);
    const existingIndex = target.items.findIndex(item => item.herbId === moved.herbId && !item.isSplit);
    if (existingIndex >= 0) {
        const existing = target.items[existingIndex];
        target.items[existingIndex] = { ...existing, count: existing.count + moved.count };
    } else {
        target.items = sortItems([...target.items, moved]);
    }
    return { next: cloned, moved };
};

const extractLocally = (
    current: HerbBag[],
    fromBag: number,
    stackId: string,
): { next: HerbBag[]; stack: HerbStack } | null => {
    const cloned = current.map(b => ({
        bagNumber: b.bagNumber,
        items: b.items.map(item => ({ ...item })),
        condition: b.condition,
    }));
    const source = cloned.find(b => b.bagNumber === fromBag);
    if (!source) {
        return null;
    }
    const index = source.items.findIndex(item => item.instanceId === stackId);
    if (index === -1) {
        return null;
    }
    const [stack] = source.items.splice(index, 1);
    if (!stack) {
        return null;
    }
    source.items = sortItems(source.items);
    return { next: cloned, stack };
};

const returnLocally = (
    current: HerbBag[],
    item: GiveBasketItem,
    allocateId: () => string,
): HerbBag[] => {
    const cloned = current.map(b => ({
        bagNumber: b.bagNumber,
        items: b.items.map(entry => ({ ...entry })),
        condition: b.condition,
    }));
    const target = ensureBag(cloned, item.fromBag);
    const existingIndex = target.items.findIndex(entry => entry.herbId === item.herbId && !entry.isSplit);
    if (existingIndex >= 0) {
        const existing = target.items[existingIndex];
        target.items[existingIndex] = { ...existing, count: existing.count + item.count };
    } else {
        target.items = sortItems([
            ...target.items,
            { herbId: item.herbId, count: item.count, instanceId: allocateId() },
        ]);
    }
    return cloned;
};

const getInitialCounts = (): HerbCounts => {
    const stored = characterStorage.get("herb_counts");
    if (!stored) {
        return undefined;
    }
    return normalizeHerbBagsState(stored);
};

const clamp = (value: number, min: number, max: number) => {
    if (max < min) {
        return min;
    }
    return Math.min(Math.max(value, min), max);
};

const getHerbStyle = (herbId: string): HerbPillStyle => {
    const cached = herbStyleCache.get(herbId);
    if (cached) {
        return cached;
    }

    let hash = 0;
    for (let index = 0; index < herbId.length; index += 1) {
        hash = ((hash << 5) - hash + herbId.charCodeAt(index)) >>> 0;
    }

    const hue = hash % 360;
    const saturation = clamp(58 + (hash % 18), 52, 82);
    const baseLightness = clamp(26 + ((hash >> 3) % 18), 22, 54);
    const depthLightness = clamp(baseLightness - 10, 10, 40);
    const hoverLightness = clamp(baseLightness + 8, 32, 72);
    const accentLightness = clamp(baseLightness + 26, 48, 92);
    const splitLightness = clamp(baseLightness + 16, 34, 80);

    const style: HerbPillStyle = {
        "--herb-pill-bg": `linear-gradient(145deg, hsl(${hue} ${saturation}% ${baseLightness}% / 0.96), hsl(${hue} ${clamp(
            saturation - 10,
            35,
            88,
        )}% ${depthLightness}% / 0.98))`,
        "--herb-pill-bg-hover": `linear-gradient(145deg, hsl(${hue} ${clamp(saturation + 6, 40, 96)}% ${hoverLightness}% / 0.98), hsl(${hue} ${clamp(
            saturation - 4,
            32,
            88,
        )}% ${baseLightness}% / 0.98))`,
        "--herb-pill-border": `hsl(${hue} ${clamp(saturation + 14, 45, 98)}% ${accentLightness}% / 0.9)`,
        "--herb-pill-border-hover": `hsl(${hue} ${clamp(saturation + 20, 52, 99)}% ${clamp(accentLightness + 6, 55, 97)}% / 0.95)`,
        "--herb-pill-bg-split": `linear-gradient(145deg, hsl(${hue} ${clamp(saturation + 10, 40, 99)}% ${splitLightness}% / 0.98), hsl(${hue} ${clamp(
            saturation,
            35,
            92,
        )}% ${clamp(baseLightness + 10, 28, 74)}% / 0.98))`,
        "--herb-pill-border-split": `hsl(${hue} ${clamp(saturation + 24, 55, 99)}% ${clamp(accentLightness + 14, 62, 99)}% / 0.98)`,
        "--herb-pill-text": `hsl(${hue} 20% 96% / 0.98)`,
    };

    herbStyleCache.set(herbId, style);
    return style;
};

const HerbManager = () => {
    const idCounter = useRef(0);
    const nextInstanceId = () => `stack-${idCounter.current++}`;
    // The counter never restarts: a reused id would name a different stack.
    const rebuildBags = (counts?: HerbCounts, previous?: HerbBag[]) => {
        const normalized = counts ? normalizeHerbBagsState(counts) : undefined;
        return buildBags(normalized, nextInstanceId, previous);
    };

    const [bags, setBags] = useState<HerbBag[]>(() => rebuildBags(getInitialCounts()));
    const [counts, setCounts] = useState<HerbBagsState>(() => getInitialCounts() ?? {});
    const [herbsData, setHerbsData] = useState<HerbsData | null>(null);
    const [filter, setFilter] = useState<HerbFilter>(EMPTY_FILTER);
    const [copied, setCopied] = useState(false);
    const [activeBag, setActiveBag] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [giveMode, setGiveMode] = useState(false);
    const [giveTargets, setGiveTargets] = useState<HerbGiveTarget[]>([]);
    const [giveTarget, setGiveTarget] = useState("");
    const [basket, setBasket] = useState<GiveBasketItem[]>([]);
    const [giveDropActive, setGiveDropActive] = useState(false);
    // Stack instance ids picked with Ctrl/Cmd+click; dragging any of them drags all.
    const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
    // Stacks out of their bags while being dragged; they return on dragend.
    const [lifted, setLifted] = useState<ReadonlySet<string>>(NO_STACKS);
    // Set between dragstart and drop/dragend, so a late lift can't hide pills after the drag.
    const dragging = useRef(false);
    const herbsDataRef = useRef<HerbsData | null>(null);
    const herbsDataPromiseRef = useRef<Promise<HerbsData | null> | null>(null);

    const closeContextMenu = useCallback(() => {
        hideContextMenu();
    }, []);

    // Custom close that also hides context menu
    const handleClose = useCallback(() => {
        closeContextMenu();
    }, [closeContextMenu]);

    const { wrapperProps, isOpen, isPinned, setIsOpen } = usePopup(POPUP_ID);
    const [isCompact, setIsCompact] = usePopupSetting(POPUP_ID, 'isCompact', false);
    const [showEffects, setShowEffects] = usePopupSetting(POPUP_ID, 'showEffects', false);
    const [mode, setMode] = usePopupSetting<HerbWindowMode>(POPUP_ID, 'mode', 'bags');
    const [listSort, setListSort] = usePopupSetting<ListSort>(POPUP_ID, 'listSort', { key: 'name', dir: 1 });
    const [openGroups, setOpenGroups] = usePopupSetting<string[]>(POPUP_ID, 'openGroups', ['heal', 'fatigue', 'antidote', 'smoke']);
    const [pinnedGroups, setPinnedGroups] = usePopupSetting<string[]>(POPUP_ID, 'pinnedGroups', []);

    // Wrap close to also hide context menu
    const wrappedOnClose = useCallback(() => {
        closeContextMenu();
        wrapperProps.onClose();
    }, [closeContextMenu, wrapperProps]);

    const ensureHerbsData = useCallback(async (): Promise<HerbsData | null> => {
        if (herbsDataRef.current) {
            return herbsDataRef.current;
        }
        if (!herbsDataPromiseRef.current) {
            herbsDataPromiseRef.current = loadHerbs()
                .then(data => {
                    herbsDataRef.current = data;
                    return data;
                })
                .finally(() => {
                    herbsDataPromiseRef.current = null;
                });
        }
        return herbsDataPromiseRef.current;
    }, []);

    const [herbsLoading, setHerbsLoading] = useState(false);
    const [herbsLoadAttempt, setHerbsLoadAttempt] = useState(0);

    // Every mode but the plain bag grid reads the herb data, so load it on open.
    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setHerbsLoading(true);
        void ensureHerbsData().then(data => {
            if (!cancelled) setHerbsData(data);
        }).catch(() => {
            if (!cancelled) setHerbsData(null);
        }).finally(() => {
            if (!cancelled) setHerbsLoading(false);
        });
        return () => { cancelled = true; };
    }, [isOpen, ensureHerbsData, herbsLoadAttempt]);

    // Check if popup is managed by layout to determine overlay visibility
    const layoutContext = useLayoutManagerOptional();
    const isLayoutManaged = layoutContext?.isLayoutMode === true;

    useEffect(() => {
        if (!isOpen) return;
        const unsubscribe = eventBus.on("herbCounts", (detail) => {
            if (detail && typeof detail === "object") {
                setError(null);
                // Fresh counts are authoritative for the bag grid; anything held
                // in the give basket would be double-counted, so drop it.
                setBasket([]);
                setSelected(new Set());
                setBags(prev => rebuildBags(detail as HerbCounts, prev));
                setCounts(normalizeHerbBagsState(detail));
            }
        });
        return () => unsubscribe();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuildBags is stable
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) {
            return;
        }
        eventBus.emit('requestHerbCounts');
    }, [isOpen]);

    useEffect(() => {
        const unsubscribeOpen = eventBus.on("herbManagerOpen", (detail) => {
            setError(null);
            if (detail && detail.mode) {
                setMode(detail.mode);
            }
            setIsOpen(true);
        });
        const unsubscribeClose = eventBus.on("herbManagerClose", () => {
            handleClose();
            setIsOpen(false);
        });
        return () => {
            unsubscribeOpen();
            unsubscribeClose();
        };
    }, [handleClose, setIsOpen, setMode]);

    useEffect(() => {
        if (!isOpen) {
            setActiveBag(null);
            setGiveMode(false);
            setGiveDropActive(false);
            setBasket([]);
            setSelected(new Set());
            setFilter(EMPTY_FILTER);
        }
    }, [isOpen]);

    const refreshGiveTargets = useCallback(() => {
        const manager = getHerbManager();
        const targets = typeof manager?.getGiveTargets === "function" ? manager.getGiveTargets() : [];
        setGiveTargets(targets);
        setGiveTarget(prev => (prev && targets.some(t => String(t.id) === prev) ? prev : (targets[0] ? String(targets[0].id) : "")));
    }, []);

    const toggleGiveMode = useCallback(() => {
        if (giveMode) {
            setGiveMode(false);
            setGiveDropActive(false);
            if (basket.length > 0) {
                setBasket([]);
                eventBus.emit('requestHerbCounts');
            }
        } else {
            refreshGiveTargets();
            setGiveMode(true);
        }
    }, [giveMode, basket.length, refreshGiveTargets]);

    const handlePillClick = (bagNumber: number, stack: HerbStack) => (event: React.MouseEvent) => {
        if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            setSelected(prev => {
                const next = new Set(prev);
                if (!next.delete(stack.instanceId)) {
                    next.add(stack.instanceId);
                }
                return next;
            });
            return;
        }
        if (!event.shiftKey) {
            setSelected(prev => (prev.size > 0 ? new Set() : prev));
            return;
        }
        event.preventDefault();
        if (stack.isSplit) {
            setBags(prev => prev.map(bag => {
                if (bag.bagNumber !== bagNumber) {
                    return bag;
                }
                const remaining = bag.items
                    .filter(item => item.instanceId !== stack.instanceId)
                    .map(item => ({ ...item }));
                const existingIndex = remaining.findIndex(item => item.herbId === stack.herbId && !item.isSplit);
                if (existingIndex >= 0) {
                    const existing = remaining[existingIndex];
                    remaining[existingIndex] = { ...existing, count: existing.count + stack.count };
                } else {
                    remaining.push({ herbId: stack.herbId, count: stack.count, instanceId: nextInstanceId() });
                }
                return { bagNumber, items: sortItems(remaining) };
            }));
            return;
        }
        if (stack.count < 2) {
            return;
        }
        const half = Math.floor(stack.count / 2);
        const remainder = stack.count - half;
        if (half <= 0 || remainder <= 0) {
            return;
        }
        setBags(prev => prev.map(bag => {
            if (bag.bagNumber !== bagNumber) {
                return bag;
            }
            const items = bag.items.map(item => item.instanceId === stack.instanceId ? { ...item, count: remainder } : { ...item });
            items.push({ herbId: stack.herbId, count: half, instanceId: nextInstanceId(), isSplit: true });
            return { bagNumber, items: sortItems(items) };
        }));
    };

    const performMove = (refs: DragRef[], toBag: number) => {
        if (busy) {
            return;
        }
        let next = bags;
        const payload: HerbMoveOptions[] = [];
        for (const ref of refs) {
            if (ref.bagNumber === toBag) {
                continue;
            }
            const moveResult = moveLocally(next, ref.bagNumber, ref.stackId, toBag, nextInstanceId);
            if (!moveResult) {
                continue;
            }
            next = moveResult.next;
            payload.push({
                herbId: moveResult.moved.herbId,
                amount: moveResult.moved.count,
                fromBag: ref.bagNumber,
                toBag,
            });
        }
        if (payload.length === 0) {
            return;
        }
        setError(null);
        setSelected(new Set());
        setBags(next);
        setBusy(true);
        const manager = getHerbManager();
        if (!manager) {
            setError("Brak połączenia z licznikiem ziół.");
            setBusy(false);
            eventBus.emit('requestHerbCounts');
            return;
        }
        Promise.resolve(manager.moveMany(payload))
            .catch(err => {
                const message = err instanceof Error ? err.message : "Nie udało się przenieść ziół.";
                setError(message);
                eventBus.emit('requestHerbCounts');
            })
            .finally(() => {
                setBusy(false);
            });
    };

    const handleDrop = (targetBag: number) => (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setActiveBag(null);
        // A moved pill unmounts before its dragend could put the rest back.
        dragging.current = false;
        setLifted(NO_STACKS);
        performMove(parseDragPayload(event), targetBag);
    };

    // The dragged pills travel as an invisible bag: clones laid out like the
    // bag they came from, with the grabbed pill kept under the cursor. It lives
    // inside the manager so the clones keep the theme variables, and goes away
    // once the browser has taken its snapshot.
    const setDragPreview = (event: React.DragEvent<HTMLElement>, stacks: DragRef[]) => {
        const grabbed = event.currentTarget;
        const root = grabbed.closest(".herb-manager");
        const content = grabbed.closest(".herb-bag-content");
        if (!root || !content) {
            return;
        }
        const preview = document.createElement("div");
        preview.className = "herb-bag-content herb-drag-preview";
        preview.style.width = `${content.getBoundingClientRect().width}px`;
        let grabbedClone: HTMLElement | null = null;
        stacks.forEach(ref => {
            const pill = root.querySelector(`[data-stack-id="${ref.stackId}"]`);
            if (pill) {
                const clone = pill.cloneNode(true) as HTMLElement;
                clone.classList.remove("herb-pill--selected", "herb-pill--dim");
                preview.appendChild(clone);
                if (pill === grabbed) {
                    grabbedClone = clone;
                }
            }
        });
        root.appendChild(preview);
        const grabbedRect = grabbed.getBoundingClientRect();
        const previewRect = preview.getBoundingClientRect();
        const cloneRect = (grabbedClone as HTMLElement | null)?.getBoundingClientRect() ?? previewRect;
        event.dataTransfer.setDragImage(
            preview,
            cloneRect.left - previewRect.left + event.clientX - grabbedRect.left,
            cloneRect.top - previewRect.top + event.clientY - grabbedRect.top,
        );
        setTimeout(() => preview.remove(), 0);
    };

    const startDrag = (event: React.DragEvent<HTMLElement>, bagNumber: number, stacks: DragRef[]) => {
        if (busy || stacks.length === 0) {
            event.preventDefault();
            return;
        }
        const serialized = JSON.stringify({ stacks } satisfies DragPayload);
        event.dataTransfer.setData("application/json", serialized);
        event.dataTransfer.setData("text/plain", serialized);
        event.dataTransfer.effectAllowed = "move";
        setDragPreview(event, stacks);
        setActiveBag(bagNumber);
        // Take the pills out of their bags only after the browser has started
        // the drag; hiding the grabbed element during dragstart cancels it.
        const ids = new Set(stacks.map(ref => ref.stackId));
        dragging.current = true;
        setTimeout(() => {
            if (dragging.current) setLifted(ids);
        }, 0);
    };

    // A selected pill carries the whole selection along; any other pill goes alone.
    const handleDragStart = (bagNumber: number, stack: HerbStack) => (event: React.DragEvent<HTMLButtonElement>) => {
        const refs = selected.has(stack.instanceId)
            ? bags.flatMap(bag => bag.items
                .filter(item => selected.has(item.instanceId))
                .map(item => ({ bagNumber: bag.bagNumber, stackId: item.instanceId })))
            : [{ bagNumber, stackId: stack.instanceId }];
        startDrag(event, bagNumber, refs);
    };

    // Clicking a bag's header selects its whole content (Ctrl/Cmd adds it to
    // the current selection); clicking a fully selected bag deselects it.
    const handleBagHeaderClick = (bag: HerbBag) => (event: React.MouseEvent) => {
        if (busy || bag.items.length === 0) {
            return;
        }
        const ids = bag.items.map(item => item.instanceId);
        const allSelected = ids.every(id => selected.has(id));
        const additive = event.ctrlKey || event.metaKey;
        const next = new Set(additive ? selected : []);
        if (allSelected) {
            ids.forEach(id => next.delete(id));
        } else {
            ids.forEach(id => next.add(id));
        }
        setSelected(next);
    };

    const handleDragEnd = () => {
        dragging.current = false;
        setActiveBag(null);
        setLifted(NO_STACKS);
    };

    const handleDragOver = (bagNumber: number) => (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setActiveBag(bagNumber);
    };

    const handleDragLeave = (bagNumber: number) => (event: React.DragEvent<HTMLDivElement>) => {
        const related = event.relatedTarget as Node | null;
        if (!related || !event.currentTarget.contains(related)) {
            setActiveBag(prev => (prev === bagNumber ? null : prev));
        }
    };

    const handleGiveDrop = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setGiveDropActive(false);
        setActiveBag(null);
        dragging.current = false;
        setLifted(NO_STACKS);
        if (busy) {
            return;
        }
        let nextBags = bags;
        let nextBasket = basket;
        for (const ref of parseDragPayload(event)) {
            const extracted = extractLocally(nextBags, ref.bagNumber, ref.stackId);
            if (!extracted) {
                continue;
            }
            nextBags = extracted.next;
            const existingIndex = nextBasket.findIndex(item => item.herbId === extracted.stack.herbId && item.fromBag === ref.bagNumber);
            if (existingIndex >= 0) {
                const existing = nextBasket[existingIndex];
                nextBasket = nextBasket.slice();
                nextBasket[existingIndex] = { ...existing, count: existing.count + extracted.stack.count };
            } else {
                nextBasket = [...nextBasket, {
                    instanceId: nextInstanceId(),
                    herbId: extracted.stack.herbId,
                    count: extracted.stack.count,
                    fromBag: ref.bagNumber,
                }];
            }
        }
        if (nextBags !== bags) {
            setSelected(new Set());
            setBags(nextBags);
            setBasket(nextBasket);
        }
    };

    const handleGiveDragOver = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setGiveDropActive(true);
    };

    const handleGiveDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
        const related = event.relatedTarget as Node | null;
        if (!related || !event.currentTarget.contains(related)) {
            setGiveDropActive(false);
        }
    };

    const removeBasketItem = (item: GiveBasketItem) => {
        if (busy) {
            return;
        }
        setBags(prev => returnLocally(prev, item, nextInstanceId));
        setBasket(prev => prev.filter(entry => entry.instanceId !== item.instanceId));
    };

    const clearBasket = () => {
        if (busy || basket.length === 0) {
            return;
        }
        setBasket([]);
        eventBus.emit('requestHerbCounts');
    };

    const performGive = () => {
        if (busy || basket.length === 0 || !giveTarget) {
            return;
        }
        const target = giveTargets.find(t => String(t.id) === giveTarget);
        if (!target) {
            refreshGiveTargets();
            return;
        }
        const manager = getHerbManager();
        if (!manager || typeof manager.give !== "function") {
            setError("Brak połączenia z licznikiem ziół.");
            return;
        }
        setError(null);
        setBusy(true);
        const items = basket.map(item => ({ herbId: item.herbId, amount: item.count, fromBag: item.fromBag }));
        Promise.resolve(manager.give(target.id, items))
            .then(result => {
                if (!result.targetFound) {
                    setError(`Nie znaleziono celu: ${target.name}.`);
                    eventBus.emit('requestHerbCounts');
                    refreshGiveTargets();
                    return;
                }
                if (result.missing.length > 0) {
                    setError(`Nie udało się wyjąć: ${result.missing.join(", ")}.`);
                }
                setBasket([]);
            })
            .catch(err => {
                const message = err instanceof Error ? err.message : "Nie udało się przekazać ziół.";
                setError(message);
                eventBus.emit('requestHerbCounts');
            })
            .finally(() => {
                setBusy(false);
            });
    };

    const handleContextMenu = (stack: HerbStack) => async (event: React.MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        const { pageX, pageY } = event;
        const data = herbsDataRef.current ?? (await ensureHerbsData());
        if (!data) {
            return;
        }
        const actions = data.herb_id_to_use?.[stack.herbId];
        if (!actions || actions.length === 0) {
            return;
        }
        openHerbContextMenu({
            herbId: stack.herbId,
            actions,
            x: pageX,
            y: pageY,
            commandPrefix: "/zi",
        });
    };

    const emptyState = useMemo(
        () => basket.length === 0 && (bags.length === 0 || bags.every(bag => bag.items.length === 0)),
        [bags, basket.length],
    );
    const basketTotal = useMemo(() => basket.reduce((sum, item) => sum + item.count, 0), [basket]);
    const selectedSummary = useMemo(() => {
        const stacks = bags.flatMap(bag => bag.items).filter(item => selected.has(item.instanceId));
        return stacks.length > 0
            ? { stacks: stacks.length, count: stacks.reduce((sum, item) => sum + item.count, 0) }
            : null;
    }, [bags, selected]);

    // Calculate optimal grid columns based on bag count
    const gridStyle = useMemo(() => {
        const bagCount = bags.length;
        if (bagCount === 0) return undefined;

        // For small numbers of bags, use exact columns to avoid stretching
        if (bagCount <= 2) {
            return { gridTemplateColumns: `repeat(${bagCount}, minmax(200px, 300px))` };
        }
        if (bagCount <= 4) {
            return { gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' };
        }
        // For larger counts, use auto-fill with standard minmax
        return undefined; // Use CSS default
    }, [bags.length]);

    const totals = useMemo(() => herbTotals(counts), [counts]);
    const ownedIds = useMemo(() => Object.keys(totals).filter(herbId => totals[herbId] > 0), [totals]);
    const catalog = mode === 'catalog';
    const availableIds = useMemo(() => catalog ? herbCatalogIds(herbsData) : ownedIds, [catalog, herbsData, ownedIds]);
    const visibleIds = useMemo(
        () => availableIds.filter(herbId => matchesHerbFilter(herbId, herbsData, filter, catalog)),
        [availableIds, herbsData, filter, catalog],
    );
    const visibleSet = useMemo(() => new Set(visibleIds), [visibleIds]);
    const filterActive = isHerbFilterActive(filter);

    const previewCopy = useCallback(
        (format: HerbCopyFormat) => formatHerbInventory(format, visibleIds, counts, herbsData, catalog),
        [visibleIds, counts, herbsData, catalog],
    );
    const handleCopy = useCallback((format: HerbCopyFormat) => {
        const text = previewCopy(format);
        if (!navigator.clipboard) {
            setError("Schowek jest niedostępny.");
            return;
        }
        navigator.clipboard.writeText(text)
            .then(() => setCopied(true))
            .catch(() => setError("Nie udało się skopiować do schowka."));
    }, [previewCopy]);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 1500);
        return () => clearTimeout(timer);
    }, [copied]);
    const copyNote = filterActive ? `Kopiuje tylko to, co pasuje do filtra (${visibleIds.length} z ${availableIds.length}).` : null;

    const changeMode = useCallback((next: HerbWindowMode) => {
        // The give basket only lives in the bag grid; leaving it puts the herbs back.
        if (next !== 'bags' && giveMode) {
            toggleGiveMode();
        }
        setSelected(new Set());
        setMode(next);
    }, [giveMode, toggleGiveMode, setMode]);

    const toggleGroup = useCallback((key: string) => {
        setOpenGroups(prev => prev.includes(key) ? prev.filter(entry => entry !== key) : [...prev, key]);
    }, [setOpenGroups]);
    const togglePin = useCallback((key: string) => {
        setPinnedGroups(prev => prev.includes(key) ? prev.filter(entry => entry !== key) : [...prev, key]);
    }, [setPinnedGroups]);

    // Woreczki-only buttons sit left of Kopiuj and the mode switch, so those
    // two stay put when the mode changes.
    const headerActions = useMemo(() => (
        <>
            {mode === 'bags' && (
            <>
            <HeaderButton active={giveMode} onClick={toggleGiveMode} title="Przekaż zioła komuś na lokacji">
                Daj
            </HeaderButton>
            <HeaderButton
                active={showEffects}
                onClick={() => setShowEffects(!showEffects)}
                title={showEffects ? 'Ukryj efekty' : 'Pokaż efekty ziół'}
            >
                Efekty
            </HeaderButton>
            <HeaderButton
                active={isCompact}
                onClick={() => setIsCompact(!isCompact)}
                title={isCompact ? 'Widok normalny' : 'Widok kompaktowy'}
            >
                Kompaktowy
            </HeaderButton>
            </>
            )}
            {mode !== 'queues' && <HerbCopyButton preview={previewCopy} onCopy={handleCopy} copied={copied} filterNote={copyNote} />}
            <Segmented<HerbWindowMode> size="sm" value={mode} options={MODE_OPTIONS} onChange={changeMode} />
        </>
    ), [mode, showEffects, isCompact, setShowEffects, setIsCompact, giveMode, toggleGiveMode, previewCopy, handleCopy, copied, copyNote, changeMode]);

    const handleBackdropClick = () => {
        if (isPinned) {
            return;
        }
        handleClose();
        setIsOpen(false);
    };

    // Render overlay only when NOT in layout managed mode and open
    const showOverlay = isOpen && !isLayoutManaged;

    return (
        <>
            {showOverlay && (
                <div
                    className={`herb-overlay${isPinned ? " herb-overlay--pinned" : ""}`}
                    role="presentation"
                    onClick={handleBackdropClick}
                />
            )}
            <DockablePopupWrapper
                {...wrapperProps}
                onClose={wrappedOnClose}
                popupType="herb"
                title="Zioła"
                minWidth={300}
                minHeight={200}
                initialWidth={1000}
                initialHeight={500}
                className="herb-window"
                bodyClassName="popup-body herb-window-body"
                headerActions={headerActions}
            >
                <div
                    className={`herb-manager${busy ? " herb-manager--busy" : ""}${isCompact ? " herb-manager--compact" : ""}`}
                    onPointerDownCapture={closeContextMenu}
                    onKeyDown={event => {
                        if (event.key === "Escape" && selected.size > 0) {
                            event.stopPropagation();
                            setSelected(new Set());
                        }
                    }}
                >
                    {error && (
                        <div className="popup-notice popup-notice--danger herb-manager-status">
                            {error}
                        </div>
                    )}
                    {mode !== 'queues' && (!emptyState || catalog) && (
                        <HerbFilterBar filter={filter} onChange={setFilter} herbIds={availableIds} herbsData={herbsData} catalog={catalog} />
                    )}
                    {mode === 'bags' && giveMode && (
                        <div
                            className={`herb-give-panel${giveDropActive ? " herb-give-panel--active" : ""}`}
                            onDragOver={handleGiveDragOver}
                            onDrop={handleGiveDrop}
                            onDragLeave={handleGiveDragLeave}
                        >
                            <div className="herb-give-header">
                                <span className="herb-give-title">Daj zioła</span>
                                <div className="herb-give-target">
                                    <select
                                        className="herb-give-select"
                                        value={giveTarget}
                                        onChange={event => setGiveTarget(event.target.value)}
                                        disabled={busy}
                                    >
                                        {giveTargets.length === 0 && <option value="">— nikogo tu nie ma —</option>}
                                        {giveTargets.some(t => t.team) && (
                                            <optgroup label="Drużyna">
                                                {giveTargets.filter(t => t.team).map(target => (
                                                    <option key={target.id} value={String(target.id)}>{target.name}</option>
                                                ))}
                                            </optgroup>
                                        )}
                                        {giveTargets.some(t => !t.team) && (
                                            <optgroup label="Pozostali">
                                                {giveTargets.filter(t => !t.team).map(target => (
                                                    <option key={target.id} value={String(target.id)}>{target.name}</option>
                                                ))}
                                            </optgroup>
                                        )}
                                    </select>
                                    <button
                                        type="button"
                                        className="herb-window__toggle"
                                        onClick={refreshGiveTargets}
                                        title="Odśwież listę drużyny"
                                    >
                                        ↻
                                    </button>
                                </div>
                            </div>
                            <div className="herb-give-basket">
                                {basket.length === 0 ? (
                                    <span className="herb-give-hint">
                                        Przeciągnij tu zioła z woreczków.
                                    </span>
                                ) : (
                                    basket.map(item => (
                                        <button
                                            key={item.instanceId}
                                            type="button"
                                            className="herb-pill"
                                            style={getHerbStyle(item.herbId)}
                                            onClick={() => removeBasketItem(item)}
                                            title={`Z woreczka ${item.fromBag} — kliknij, aby odłożyć`}
                                        >
                                            <span className="herb-pill-count">{item.count} ×</span>
                                            <span className="herb-pill-label">{item.herbId}</span>
                                        </button>
                                    ))
                                )}
                            </div>
                            <div className="herb-give-actions">
                                <button
                                    type="button"
                                    className="herb-give-btn"
                                    onClick={clearBasket}
                                    disabled={busy || basket.length === 0}
                                >
                                    Wyczyść
                                </button>
                                <button
                                    type="button"
                                    className="herb-give-btn herb-give-btn--primary"
                                    onClick={performGive}
                                    disabled={busy || basket.length === 0 || !giveTarget}
                                >
                                    Daj{basketTotal > 0 ? ` (${basketTotal} szt.)` : ""}
                                </button>
                            </div>
                        </div>
                    )}
                    {mode === 'queues' ? <HerbQueues /> : catalog && !herbsData ? (
                        <div className="popup-notice herb-manager-status">
                            {herbsLoading ? 'Ładowanie katalogu ziół…' : <>
                                Nie udało się wczytać katalogu ziół.
                                <button type="button" className="popup-btn" onClick={() => setHerbsLoadAttempt(attempt => attempt + 1)}>Spróbuj ponownie</button>
                            </>}
                        </div>
                    ) : emptyState && !catalog ? (
                        <div className="popup-notice herb-manager-status">
                            Brak danych o woreczkach. Użyj aliasu <code>/ziola_buduj</code>, aby odświeżyć zawartość.
                        </div>
                    ) : mode === 'list' || catalog ? (
                        <HerbListView
                            catalog={catalog}
                            herbIds={visibleIds}
                            totals={totals}
                            herbsData={herbsData}
                            sort={listSort}
                            onSort={setListSort}
                        />
                    ) : mode === 'effects' ? (
                        <HerbEffectsView
                            herbIds={visibleIds}
                            totals={totals}
                            herbsData={herbsData}
                            group={filter.group}
                            openGroups={openGroups}
                            onToggleGroup={toggleGroup}
                            pinnedGroups={pinnedGroups}
                            onTogglePin={togglePin}
                        />
                    ) : (
                        <div className="herb-grid" style={gridStyle}>
                            {bags.map(bag => {
                                const inBag = bag.items.filter(item => !lifted.has(item.instanceId));
                                const totalCount = inBag.reduce((sum, item) => sum + item.count, 0);
                                const selectedInBag = bag.items.filter(item => selected.has(item.instanceId)).length;
                                const conditionValue =
                                    typeof bag.condition === "number"
                                        ? Math.min(5, Math.max(1, Math.round(bag.condition)))
                                        : null;
                                return (
                                    <div
                                        key={bag.bagNumber}
                                        className={`herb-bag${activeBag === bag.bagNumber ? " herb-bag-drop-target" : ""}`}
                                        onDragOver={handleDragOver(bag.bagNumber)}
                                        onDrop={handleDrop(bag.bagNumber)}
                                        onDragLeave={handleDragLeave(bag.bagNumber)}
                                    >
                                        <div
                                            className={`herb-bag-header${bag.items.length > 0 ? " herb-bag-header--selectable" : ""}${selectedInBag > 0 && selectedInBag === bag.items.length ? " herb-bag-header--selected" : ""}`}
                                            onClick={handleBagHeaderClick(bag)}
                                            title={bag.items.length > 0
                                                ? (selectedInBag === bag.items.length ? "Odznacz woreczek" : "Zaznacz całą zawartość, potem przeciągnij dowolne zioło")
                                                : undefined}
                                        >
                                            <span className="herb-bag-title">
                                                {bag.items.length > 0 && (
                                                    selectedInBag === 0 ? <Square className="herb-bag-check" size={14} />
                                                        : selectedInBag === bag.items.length ? <SquareCheck className="herb-bag-check" size={14} />
                                                            : <SquareMinus className="herb-bag-check" size={14} />
                                                )}
                                                Woreczek {bag.bagNumber}
                                            </span>
                                            <div className="herb-bag-meta">
                                                {conditionValue !== null && (
                                                    <span
                                                        className={`herb-bag-condition herb-bag-condition--${getConditionVariant(conditionValue)}`}
                                                        title={`Stan woreczka: ${conditionValue}/5`}
                                                    >
                                                        {conditionValue}/5
                                                    </span>
                                                )}
                                                <span className="herb-bag-count">{totalCount} szt.</span>
                                            </div>
                                        </div>
                                        <div className="herb-bag-content">
                                            {inBag.length === 0 && (
                                                <div className="herb-bag-empty">Pusty woreczek</div>
                                            )}
                                            {/* Lifted pills stay mounted (hidden) so their dragend still fires. */}
                                            {bag.items.map(stack => {
                                                    const effects = showEffects
                                                        ? (herbsDataRef.current?.herb_id_to_use[stack.herbId] ?? [])
                                                        : [];
                                                    return (
                                                        <button
                                                            key={stack.instanceId}
                                                            type="button"
                                                            className={`herb-pill${stack.isSplit ? " herb-pill-split" : ""}${showEffects ? " herb-pill--with-effects" : ""}${filterActive && !visibleSet.has(stack.herbId) ? " herb-pill--dim" : ""}${selected.has(stack.instanceId) ? " herb-pill--selected" : ""}${lifted.has(stack.instanceId) ? " herb-pill--lifted" : ""}`}
                                                            style={getHerbStyle(stack.herbId)}
                                                            data-stack-id={stack.instanceId}
                                                            draggable={!busy}
                                                            onDragStart={handleDragStart(bag.bagNumber, stack)}
                                                            onDragEnd={handleDragEnd}
                                                            onClick={handlePillClick(bag.bagNumber, stack)}
                                                            onContextMenu={handleContextMenu(stack)}
                                                        >
                                                            {effects.length > 0 ? (
                                                                <span className="herb-pill-row">
                                                                    <span className="herb-pill-count">{stack.count} ×</span>
                                                                    <span className="herb-pill-label">{stack.herbId}</span>
                                                                </span>
                                                            ) : (
                                                                <>
                                                                    <span className="herb-pill-count">{stack.count} ×</span>
                                                                    <span className="herb-pill-label">{stack.herbId}</span>
                                                                </>
                                                            )}
                                                            {effects.length > 0 && (() => {
                                                                const grouped = Array.from(effects.reduce((map, use) => {
                                                                    const stripped = stripMudletColors(use.effect).trim();
                                                                    if (!stripped || stripped === '--' || stripped === '---' || stripped === 'tr') return map;
                                                                    const list = map.get(use.action) ?? [];
                                                                    list.push(stripped);
                                                                    map.set(use.action, list);
                                                                    return map;
                                                                }, new Map<string, string[]>()));
                                                                if (grouped.length === 0) return null;
                                                                return (
                                                                    <span className="herb-pill-effects">
                                                                        {grouped.map(([action, effs]) => (
                                                                            <span key={action} className="herb-pill-effect">
                                                                                {effs.join(', ')}
                                                                            </span>
                                                                        ))}
                                                                    </span>
                                                                );
                                                            })()}
                                                        </button>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
                {mode === 'bags' && !emptyState && (
                    <div className="herb-manager__footer">
                        {selectedSummary ? (
                            <span className="herb-manager__hint">
                                Zaznaczono <b>{selectedSummary.stacks}</b> ({selectedSummary.count} szt.) · przeciągnij dowolne, by przenieść wszystkie · Esc: odznacz
                            </span>
                        ) : (
                            <span className="herb-manager__hint">
                                <kbd>Ctrl</kbd>+klik: zaznacz · klik w nagłówek: cały woreczek · <kbd>Shift</kbd>+klik: podziel stos na pół · prawy klik: użyj
                            </span>
                        )}
                    </div>
                )}
            </DockablePopupWrapper>
        </>
    );
};

export default HerbManager;

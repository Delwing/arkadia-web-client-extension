import type { DepositDbResult } from "@modules/data/depositDbImport.shared";
import type { ImproveDbResult } from "@modules/data/improveDbImport.shared";
import type { KillDbResult } from "@modules/data/killDbImport.shared";
import type { ParsedMultibindDatabase } from "@web/options/multibindImport.shared.ts";
import { parseInWorker } from "./parseInWorker";

/**
 * Reading the Mudlet databases, each in its own worker: one place for the rows
 * of "Import z innych klientów" and the first-run wizard. Vite bundles a worker
 * only from a literal `new Worker(new URL(…))`, hence one function per file.
 */

export async function parseKillDb(file: Blob): Promise<KillDbResult> {
    return parseInWorker<KillDbResult>(
        () => new Worker(new URL("@modules/data/killDbImport.worker.ts", import.meta.url), { type: "module" }),
        await file.arrayBuffer(),
    );
}

export async function parseDepositDb(file: Blob): Promise<DepositDbResult> {
    return parseInWorker<DepositDbResult>(
        () => new Worker(new URL("@modules/data/depositDbImport.worker.ts", import.meta.url), { type: "module" }),
        await file.arrayBuffer(),
    );
}

export async function parseImproveDb(file: Blob): Promise<ImproveDbResult> {
    return parseInWorker<ImproveDbResult>(
        () => new Worker(new URL("@modules/data/improveDbImport.worker.ts", import.meta.url), { type: "module" }),
        await file.arrayBuffer(),
    );
}

export async function parseMultibindDb(file: Blob): Promise<ParsedMultibindDatabase> {
    return parseInWorker<ParsedMultibindDatabase>(
        () => new Worker(new URL("../options/multibindImport.worker.ts", import.meta.url), { type: "module" }),
        await file.arrayBuffer(),
    );
}

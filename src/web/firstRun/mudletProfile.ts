/**
 * Finding the Mudlet databases in a folder the player picked.
 *
 * Mudlet keeps each `db:create` database as `Database_<name>.db` straight in
 * the profile folder (`~/.config/mudlet/profiles/<profil>`). The player may pick
 * that folder or the `profiles` folder above it, so files are grouped by the
 * folder they sit in: each folder holding one of ours is a profile.
 */

export type MudletDbKind = "multibinds" | "zabici" | "depozyty" | "postepy";

export interface MudletDbDef {
    kind: MudletDbKind;
    title: string;
    file: string;
}

/** The databases the wizard imports, in the order it lists them. */
export const MUDLET_DBS: MudletDbDef[] = [
    { kind: "multibinds", title: "Multibindy", file: "Database_multibinds.db" },
    { kind: "zabici", title: "Zabici", file: "Database_counterdaysum.db" },
    { kind: "depozyty", title: "Depozyty", file: "Database_boxestwo.db" },
    { kind: "postepy", title: "Postępy", file: "Database_improvee.db" },
];

/** What a folder picker hands over, reduced to what is read here. */
export interface PickedFile {
    name: string;
    /** Path from the picked folder, folder included: `Arkadia/Database_improvee.db`. */
    webkitRelativePath: string;
}

export interface MudletProfile<F extends PickedFile = PickedFile> {
    /** The folder's name: the profile's name in Mudlet. */
    name: string;
    /** Path of the folder from the picked one, for telling same-named folders apart. */
    path: string;
    files: Partial<Record<MudletDbKind, F>>;
}

const BY_NAME = new Map(MUDLET_DBS.map((db) => [db.file.toLowerCase(), db.kind]));

/** Every folder holding at least one of the databases, the fullest first. */
export function findMudletProfiles<F extends PickedFile>(files: Iterable<F>): MudletProfile<F>[] {
    const profiles = new Map<string, MudletProfile<F>>();
    for (const file of files) {
        const kind = BY_NAME.get(file.name.toLowerCase());
        if (!kind) continue;
        const parts = (file.webkitRelativePath || file.name).split("/");
        parts.pop();
        const path = parts.join("/");
        let profile = profiles.get(path);
        if (!profile) {
            profile = { name: parts[parts.length - 1] ?? "", path, files: {} };
            profiles.set(path, profile);
        }
        profile.files[kind] = file;
    }
    const count = (p: MudletProfile<F>) => Object.keys(p.files).length;
    return [...profiles.values()].sort((a, b) => count(b) - count(a) || a.path.localeCompare(b.path));
}

export type DesktopOs = "windows" | "mac" | "linux";

/** Where Mudlet keeps its profiles, as each system's file dialog takes a typed path. */
export const PROFILES_PATH: Record<DesktopOs, string> = {
    windows: "%USERPROFILE%\\.config\\mudlet\\profiles",
    mac: "~/.config/mudlet/profiles",
    linux: "~/.config/mudlet/profiles",
};

/** How to type a path into that system's file dialog. */
export const PASTE_HINT: Record<DesktopOs, string> = {
    windows: "wklej ścieżkę w pasek adresu okna i naciśnij Enter",
    mac: "naciśnij ⌘⇧G, wklej ścieżkę i naciśnij Enter",
    linux: "naciśnij Ctrl+L, wklej ścieżkę i naciśnij Enter",
};

export function desktopOs(platform: string, userAgent: string): DesktopOs {
    const text = `${platform} ${userAgent}`;
    if (/Win/i.test(text)) return "windows";
    if (/Mac/i.test(text)) return "mac";
    return "linux";
}

import { parseComparisonStats } from "@client/scripts/comparisonUtils.ts";
import { formatComparisonTable } from "@client/scripts/compareAll.ts";
import { AnsiAwareBuffer } from "@client/ansi/FormatState.ts";

describe("parseComparisonStats", () => {
    const strengthCases = [
        ["duzo slabsz", 5],
        ["znacznie slabsz", 4],
        ["slabsz", 3],
        ["troche slabsz", 2],
        ["niewiele slabsz", 1],
        ["duzo mniej siln", 5],
        ["znacznie mniej siln", 4],
        ["mniej siln", 3],
        ["troche mniej siln", 2],
        ["niewiele mniej siln", 1],
        ["rownie siln", 0],
        ["niewiele silniejsz", -1],
        ["troche silniejsz", -2],
        ["silniejsz", -3],
        ["znacznie silniejsz", -4],
        ["duzo silniejsz", -5],
    ] as const;

    for (const [stem, difference] of strengthCases) {
        for (const ending of ["y", "a"]) {
            it(`parses ${stem}${ending} as strength ${difference}`, () => {
                expect(parseComparisonStats(stem + ending)).toEqual({ sil: difference });
            });
        }
    }

    it("parses weaker strength alongside the other traits", () => {
        expect(parseComparisonStats("troche slabszy, lepiej zbudowany i niewiele zreczniejszy"))
            .toEqual({ sil: 2, wyt: -3, zre: -1 });
    });

    it("parses equal and stronger traits", () => {
        expect(parseComparisonStats("rownie silna, rownie dobrze zbudowana i rownie zreczna"))
            .toEqual({ sil: 0, wyt: 0, zre: 0 });
        expect(parseComparisonStats("duzo silniejszy, mniej zreczny i duzo gorzej zbudowany"))
            .toEqual({ sil: -5, zre: 3, wyt: 5 });
    });

    it("does not mistake an unknown strength description for equality", () => {
        expect(parseComparisonStats("bardzo silny, rownie zreczny")).toEqual({ zre: 0 });
    });
});

describe("formatComparisonTable", () => {
    function cells(description: string) {
        const results = new Map([
            ["Khurg", {
                stats: parseComparisonStats(description),
                buffer: new AnsiAwareBuffer("Khurg"),
            }],
        ]);
        return formatComparisonTable(results, new Map()).text.split("\n")[2].trim().split(/\s+/);
    }

    it("shows a positive strength difference and calculates the complete total", () => {
        expect(cells("troche slabszy, lepiej zbudowany i niewiele zreczniejszy"))
            .toEqual(["1", "Khurg", "+2", "-1", "-3", "-2"]);
    });

    it("distinguishes an unknown strength and total from equal stats", () => {
        expect(cells("rownie dobrze zbudowany i rownie zreczny"))
            .toEqual(["1", "Khurg", "?", "0", "0", "?"]);
    });

    it("shows a zero total for three equal traits", () => {
        expect(cells("rownie silny, rownie dobrze zbudowany i rownie zreczny"))
            .toEqual(["1", "Khurg", "0", "0", "0", "0"]);
    });
});

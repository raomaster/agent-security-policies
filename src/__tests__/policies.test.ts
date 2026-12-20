import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { POLICY_DETAIL_FILES } from "../agents.js";

const root = path.resolve(__dirname, "..", "..");
const read = (file: string): string => fs.readFileSync(path.join(root, file), "utf-8");

function yamlRanking(): string[] {
    return [...read("policies/cwe_top25.yaml").matchAll(/^\s+cwe:\s*CWE-(\d+)\s*$/gm)].map((m) => m[1]);
}

function sectionAfter(content: string, heading: string): string {
    const start = content.indexOf(heading);
    expect(start).toBeGreaterThanOrEqual(0);
    const rest = content.slice(start + heading.length);
    const next = rest.search(/^## /m);
    return next === -1 ? rest : rest.slice(0, next);
}

describe("CWE Top 25 ranking consistency", () => {
    it("cwe_top25.yaml lists 25 unique CWEs", () => {
        const ids = yamlRanking();
        expect(ids).toHaveLength(25);
        expect(new Set(ids).size).toBe(25);
    });

    it("AGENT_RULES.md quick reference follows the YAML ranking", () => {
        const table = sectionAfter(read("AGENT_RULES.md"), "## CWE/SANS Top 25");
        const ids = [...table.matchAll(/^\|\s*\d+\s*\|\s*CWE-(\d+)\s*\|/gm)].map((m) => m[1]);
        expect(ids).toEqual(yamlRanking());
    });

    it("AGENT_RULES_LITE.md line follows the YAML ranking", () => {
        const line = sectionAfter(read("AGENT_RULES_LITE.md"), "## CWE/SANS Top 25");
        const ids = [...line.matchAll(/(?:^|\|)\s*(\d+)\s+\S/gm)].map((m) => m[1]);
        expect(ids).toEqual(yamlRanking());
    });
});

// Summarized policies: the file in policies/ is the short version an agent reads first;
// policies/detail/ holds the full guidance, opened only for the item at hand.
const SUMMARY_MAX_CHARS = 2800; // ~700 tokens

function idsIn(file: string, pattern: RegExp): string[] {
    return [...new Set([...read(file).matchAll(pattern)].map((m) => m[1]))];
}

const SUMMARIZED: Record<string, RegExp[]> = {
    "llm_security.yaml": [/\b(LLM\d{2})\b/g],
    "owasp_agentic.yaml": [/\b(ASI\d{2})\b/g],
    "owasp_masvs.yaml": [/\b(MASVS-[A-Z]+-\d+)\b/g],
    "owasp_secure_headers.yaml": [/^\s+header:\s*"?([A-Za-z0-9-]+)"?\s*$/gm, /^\s+- (?!CWE-)([A-Z][A-Za-z0-9-]+)\s*(?:#.*)?$/gm],
};

// Escapes every RegExp metacharacter, backslash included, so a path matches literally.
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("summarized policies", () => {
    it("POLICY_DETAIL_FILES matches the summarized set", () => {
        expect([...POLICY_DETAIL_FILES].sort()).toEqual(Object.keys(SUMMARIZED).sort());
    });

    for (const [file, patterns] of Object.entries(SUMMARIZED)) {
        describe(file, () => {
            const summary = `policies/${file}`;
            const detail = `policies/detail/${file}`;

            it("summary stays under the token budget", () => {
                expect(read(summary).length).toBeLessThan(SUMMARY_MAX_CHARS);
            });

            it("summary points to its detail file, which exists", () => {
                expect(read(summary)).toMatch(new RegExp(`^detail: ${escapeRegExp(detail)}\\s*$`, "m"));
                expect(fs.existsSync(path.join(root, detail))).toBe(true);
            });

            it("summary list items are quoted strings, one per item", () => {
                const items = read(summary).split("\n").filter((l) => /^\s+- /.test(l));
                expect(items.length).toBeGreaterThan(0);
                if (file !== "owasp_secure_headers.yaml") {
                    for (const line of items) expect(line).toMatch(/^\s+- "[^"]+"\s*$/);
                }
            });

            it("summary keeps every item the detail file defines", () => {
                for (const pattern of patterns) {
                    const inDetail = idsIn(detail, pattern);
                    expect(inDetail.length).toBeGreaterThan(0);
                    const summaryText = read(summary);
                    for (const id of inDetail) expect(summaryText).toContain(id);
                }
            });
        });
    }
});

describe("MASVS structure", () => {
    const summary = read("policies/owasp_masvs.yaml");
    const detail = read("policies/detail/owasp_masvs.yaml");
    const categories = [...detail.matchAll(/^\s+- id:\s*(MASVS-[A-Z]+)\s*$/gm)].map((m) => m[1]);

    it("every 2.1.0 category in the detail has controls in the summary", () => {
        const official = categories.filter((c) => c !== "MASVS-ARCH");
        expect(official).toHaveLength(8);
        for (const cat of official) expect(summary).toMatch(new RegExp(`"${cat}-\\d+:`));
    });

    it("summary lists exactly 24 controls", () => {
        const controls = summary.slice(summary.indexOf("\ncontrols:"), summary.indexOf("\nlegacy:"));
        expect([...controls.matchAll(/^\s+- "MASVS-[A-Z]+-\d+:/gm)]).toHaveLength(24);
    });

    // MASVS 2.0 dropped MASVS-ARCH. Its checks are kept under a separate top-level
    // legacy key, outside the 24 controls, so nothing published in 1.x is lost.
    it("MASVS-ARCH lives only under the top-level legacy key", () => {
        for (const text of [summary, detail]) {
            const legacy = text.indexOf("\nlegacy:\n");
            expect(legacy).toBeGreaterThan(0);
            const code = text.split("\n").filter((l) => !l.trimStart().startsWith("#")).join("\n");
            expect(code.indexOf("MASVS-ARCH")).toBeGreaterThan(code.indexOf("\nlegacy:\n"));
        }
        expect(detail.slice(detail.indexOf("\nlegacy:\n"))).toContain("threat model");
    });
});

describe("Secure Headers summary", () => {
    const summary = read("policies/owasp_secure_headers.yaml");
    const detail = read("policies/detail/owasp_secure_headers.yaml");
    const added = [...summary.matchAll(/^\s+- ([A-Za-z0-9-]+) \| (HIGH|MEDIUM|LOW) \| \S/gm)].map((m) => m[1]);
    const removed = (summary.match(/^remove: \[([^\]]+)\]$/m)?.[1] ?? "").split(",").map((h) => h.trim());
    const detailAdd = [...detail.matchAll(/^\s+header:\s*"?([A-Za-z0-9-]+)"?\s*$/gm)].map((m) => m[1]);
    const detailRemove = [...detail.slice(detail.indexOf("headers_to_remove:")).matchAll(/^\s+- (?!CWE-)"?([^"\s#]+)"?\s*(?:#.*)?$/gm)].map((m) => m[1]);

    it("lists each header to add exactly once, the same set as the detail", () => {
        expect(new Set(added).size).toBe(added.length);
        expect([...added].sort()).toEqual([...new Set(detailAdd)].sort());
    });

    it("limits Clear-Site-Data to logout and reset responses, never site-wide", () => {
        // Sent on every response it deletes the session cookies and storage, breaking login.
        const line = summary.split("\n").find((l) => /^\s+- Clear-Site-Data \|/.test(l)) ?? "";
        expect(line).toMatch(/logout/);
        expect(line).toMatch(/never (on )?all responses|never site-wide/);
    });

    it("lists each header to remove exactly once, the same set as the detail", () => {
        expect(new Set(removed).size).toBe(removed.length);
        expect([...removed].sort()).toEqual([...new Set(detailRemove)].sort());
    });
});

describe("CWE Top 25 prevention text", () => {
    it("CWE-639 requires an authorization check on every object a client key resolves to", () => {
        // Indirect references alone still let a valid key name another user's object (MITRE CWE-639).
        const entry = read("policies/cwe_top25.yaml").split("cwe: CWE-639")[1]?.split("- rank:")[0] ?? "";
        expect(entry).toMatch(/prevention:.*(ownership|tenant|permission)/);
        expect(entry).toMatch(/every (resolved )?object/);
    });
});

describe("LLM Top 10 2026 renumbering", () => {
    const detail = read("policies/detail/llm_security.yaml");
    const ids = [...detail.matchAll(/^\s+- id:\s*(LLM\d{2})\s*$/gm)].map((m) => m[1]);
    const ids2025 = [...detail.matchAll(/^\s+id_2025:\s*(LLM\d{2})\s*$/gm)].map((m) => m[1]);
    const TEN = Array.from({ length: 10 }, (_, i) => `LLM${String(i + 1).padStart(2, "0")}`);

    it("detail lists LLM01-LLM10 in order", () => {
        expect(ids).toEqual(TEN);
    });

    it("id_2025 maps every risk to a distinct 2025 ID", () => {
        expect(ids2025).toHaveLength(10);
        expect([...ids2025].sort()).toEqual(TEN);
    });
});

describe("Agentic Top 10 2026", () => {
    const detail = read("policies/detail/owasp_agentic.yaml");
    const llmIds = new Set([...read("policies/detail/llm_security.yaml").matchAll(/^\s+- id:\s*(LLM\d{2})\s*$/gm)].map((m) => m[1]));
    const ids = [...detail.matchAll(/^\s+- id:\s*(ASI\d{2})\s*$/gm)].map((m) => m[1]);

    it("detail lists ASI01-ASI10 in order", () => {
        expect(ids).toEqual(Array.from({ length: 10 }, (_, i) => `ASI${String(i + 1).padStart(2, "0")}`));
    });

    it("related_llm uses only IDs of the LLM Top 10 2026 detail", () => {
        const refs = [...detail.matchAll(/^\s+related_llm:\s*\[([^\]]*)\]\s*(?:#.*)?$/gm)];
        expect(refs).toHaveLength(10);
        for (const m of refs) {
            for (const id of m[1].split(",").map((s) => s.trim()).filter(Boolean)) expect(llmIds).toContain(id);
        }
    });
});

describe("LLM and Agentic summaries name each risk as the detail does", () => {
    const names = (file: string, prefix: string) =>
        [...read(file).matchAll(new RegExp(`^\\s+- id:\\s*(${prefix}\\d{2})\\s*\\n(?:\\s+[a-z_0-9]+:.*\\n)*?\\s+name:\\s*"?([^"\\n]+?)"?\\s*$`, "gm"))]
            .map((m) => [m[1], m[2]] as const);

    it.each([["llm_security.yaml", "LLM"], ["owasp_agentic.yaml", "ASI"]])("%s", (file, prefix) => {
        const summary = read(`policies/${file}`);
        const detailNames = names(`policies/detail/${file}`, prefix);
        expect(detailNames).toHaveLength(10);
        for (const [id, name] of detailNames) expect(summary).toContain(`"${id} ${name}:`);
    });
});

describe("Agentic related_llm follows the cited 2025 IDs", () => {
    const llm = read("policies/detail/llm_security.yaml");
    const to2026 = new Map([...llm.matchAll(/^\s+- id:\s*(LLM\d{2})\s*\n\s+id_2025:\s*(LLM\d{2})\s*$/gm)].map((m) => [m[2], m[1]]));
    const detail = read("policies/detail/owasp_agentic.yaml");
    const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
    const pairs = [...detail.matchAll(/^\s+related_llm:\s*\[([^\]]*)\][^\n]*\n\s+related_llm_2025:\s*\[([^\]]*)\]/gm)];

    it("every risk carries both lists, and converting 2025 to 2026 gives related_llm", () => {
        expect(pairs).toHaveLength(10);
        for (const m of pairs) expect(list(m[1])).toEqual(list(m[2]).map((id) => to2026.get(id)));
    });
});

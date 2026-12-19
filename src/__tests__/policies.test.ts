import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { POLICY_DETAIL_FILES } from "../agents.js";

const root = process.cwd();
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
    "owasp_masvs.yaml": [/\b(MASVS-[A-Z]+-\d+)\b/g],
    "owasp_secure_headers.yaml": [/^\s+header:\s*"?([A-Za-z0-9-]+)"?\s*$/gm, /^\s+- (?!CWE-)([A-Z][A-Za-z0-9-]+)\s*(?:#.*)?$/gm],
};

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
                expect(read(summary)).toContain(detail);
                expect(fs.existsSync(path.join(root, detail))).toBe(true);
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

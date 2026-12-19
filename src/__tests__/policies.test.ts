import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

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

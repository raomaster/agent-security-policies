import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { POLICY_FILES, POLICY_DETAIL_FILES } from "../agents.js";

// Every place that states the package version, a release, or a standard's edition
// must agree. Releases follow Semantic Versioning and Keep a Changelog.

const root = path.resolve(__dirname, "..", "..");
const read = (file: string): string => fs.readFileSync(path.join(root, file), "utf-8");
const json = (file: string): Record<string, any> => JSON.parse(read(file));

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const pkgVersion: string = json("package.json").version;

type Semver = [number, number, number];
const parse = (v: string): Semver => {
    const m = v.match(SEMVER);
    if (!m) throw new Error(`not semver: ${v}`);
    return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const compare = (a: Semver, b: Semver): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

interface Heading { label: string; date?: string; line: number; }

function changelogHeadings(): Heading[] {
    return read("CHANGELOG.md")
        .split("\n")
        .map((text, i) => ({ text, line: i + 1 }))
        .filter(({ text }) => text.startsWith("## "))
        .map(({ text, line }) => {
            const m = text.match(/^## \[([^\]]+)\](?:\s+[—-]\s+(\S+))?\s*$/);
            if (!m) throw new Error(`CHANGELOG.md:${line} malformed release heading: ${text}`);
            return { label: m[1], date: m[2], line };
        });
}

function releases(): Heading[] {
    return changelogHeadings().filter((h) => h.label !== "Unreleased");
}

function releaseSection(version: string): string {
    const content = read("CHANGELOG.md");
    const start = content.indexOf(`## [${version}]`);
    expect(start).toBeGreaterThanOrEqual(0);
    const rest = content.slice(start + 4);
    const next = rest.search(/^## /m);
    return next === -1 ? rest : rest.slice(0, next);
}

/** Top-level scalar of a policy YAML file (the files use flat `key: "value"` metadata). */
function topLevel(file: string, key: string): string | undefined {
    const m = read(file).match(new RegExp(`^${key}:\\s*"?([^"#\\n]+?)"?\\s*(?:#.*)?$`, "m"));
    return m?.[1];
}

describe("package version", () => {
    it("package.json version is plain semver", () => {
        expect(pkgVersion).toMatch(SEMVER);
    });

    it("README version badge matches package.json", () => {
        const badge = read("README.md").match(/badge\/version-([0-9.]+)-/);
        expect(badge?.[1]).toBe(pkgVersion);
    });
});

describe("CHANGELOG.md", () => {
    it("has at most one [Unreleased] section, and only at the top", () => {
        const headings = changelogHeadings();
        const unreleased = headings.filter((h) => h.label === "Unreleased");
        expect(unreleased.length).toBeLessThanOrEqual(1);
        if (unreleased.length === 1) expect(headings[0].label).toBe("Unreleased");
    });

    it("every release heading is semver with an ISO date", () => {
        for (const h of releases()) {
            expect(h.label, `CHANGELOG.md:${h.line}`).toMatch(SEMVER);
            expect(h.date, `CHANGELOG.md:${h.line}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }
    });

    it("releases are listed newest first, without duplicates", () => {
        const versions = releases().map((h) => parse(h.label));
        for (let i = 1; i < versions.length; i++) {
            expect(compare(versions[i - 1], versions[i]), `${releases()[i].label} out of order`).toBeGreaterThan(0);
        }
    });

    it("latest release is the package.json version", () => {
        expect(releases()[0].label).toBe(pkgVersion);
    });

    it("a major release documents breaking changes and links an existing migration guide", () => {
        const [latest, previous] = releases();
        if (!previous || parse(latest.label)[0] === parse(previous.label)[0]) return;
        const section = releaseSection(latest.label);
        expect(section).toMatch(/^- \*\*BREAKING\*\*/m);
        const guide = section.match(/\((docs\/migration[^)]+\.md)\)/)?.[1];
        expect(guide, "migration guide link").toBeDefined();
        expect(fs.existsSync(path.join(root, guide!))).toBe(true);
    });
});

describe("policy metadata", () => {
    const all = [
        ...POLICY_FILES.map((f) => `policies/${f}`),
        ...POLICY_DETAIL_FILES.map((f) => `policies/detail/${f}`),
    ];

    it.each(all)("%s declares a version", (file) => {
        expect(topLevel(file, "version")).toBeTruthy();
    });

    it.each([...POLICY_DETAIL_FILES])("summary and detail of %s declare the same version", (file) => {
        expect(topLevel(`policies/${file}`, "version")).toBe(topLevel(`policies/detail/${file}`, "version"));
    });

    // README "Standards Covered" table ↔ the edition each policy file implements.
    const STANDARD_ROWS: Record<string, string> = {
        "OWASP ASVS": "owasp_asvs.yaml",
        "OWASP MASVS (mobile)": "owasp_masvs.yaml",
        "OWASP Top 10 LLM": "llm_security.yaml",
        "OWASP Top 10 Agentic": "owasp_agentic.yaml",
        "OWASP Proactive Controls": "owasp_proactive_controls.yaml",
        "CWE/SANS Top 25": "cwe_top25.yaml",
        "OWASP Secure Headers": "owasp_secure_headers.yaml",
    };

    it.each(Object.entries(STANDARD_ROWS))("README lists %s at the edition of policies/%s", (standard, file) => {
        const row = read("README.md").split("\n").find((l) => l.startsWith(`| ${standard} |`));
        expect(row, `README row for ${standard}`).toBeDefined();
        const edition = row!.split("|")[2].trim();
        expect(edition).toBe(topLevel(`policies/${file}`, "version"));
    });
});

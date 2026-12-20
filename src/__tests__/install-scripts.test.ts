import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { execFileSync } from "node:child_process";
import { stripYamlFrontmatter } from "../installer.js";
import { POLICY_FILES, POLICY_DETAIL_FILES, SKILLS_LIST } from "../agents.js";

// install.sh and install.ps1 are standalone copies of the installer's file
// lists. They must stay in sync with src/agents.ts and never reference the
// commands/ directory removed in 2.0.0.

const root = path.resolve(__dirname, "..", "..");
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf-8");
const sh = read("install.sh");
const ps1 = read("install.ps1");

const shList = (re: RegExp): string[] => (sh.match(re)?.[1] ?? "").trim().split(/\s+/).filter(Boolean);
const psList = (re: RegExp): string[] => [...(ps1.match(re)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const sorted = (a: readonly string[]) => [...a].sort();
const skillIds = SKILLS_LIST.map((s) => s.id);

describe("install.sh stays in sync with the TypeScript installer", () => {
    it("installs the same skills", () => {
        expect(sorted(shList(/^SKILLS_LIST="([^"]*)"/m))).toEqual(sorted(skillIds));
    });

    it("installs the same policies", () => {
        expect(sorted(shList(/mkdir -p "\$TARGET_DIR\/policies"\nfor policy in ([^;]*); do/))).toEqual(sorted(POLICY_FILES));
    });

    it("installs the same policy details", () => {
        expect(sorted(shList(/mkdir -p "\$TARGET_DIR\/policies\/detail"\nfor policy in ([^;]*); do/))).toEqual(sorted(POLICY_DETAIL_FILES));
    });

    it("has no commands/ leftovers and fails on HTTP errors", () => {
        expect(sh).not.toMatch(/COMMANDS_LIST|\/commands\/\$cmd|opencode\/command/);
        expect(sh).not.toMatch(/curl -sSL "\$REPO_URL/);
        expect(sh).toMatch(/curl -fsSL "\$REPO_URL/);
    });
});

describe("install.ps1 stays in sync with the TypeScript installer", () => {
    it("installs the same skills", () => {
        expect(sorted(psList(/^\$SkillsList\s*=\s*@\(([^)]*)\)/m))).toEqual(sorted(skillIds));
    });

    it("installs the same policies", () => {
        expect(sorted(psList(/^\$PolicyFiles\s*=\s*@\(([^)]*)\)/m))).toEqual(sorted(POLICY_FILES));
    });

    it("installs the same policy details", () => {
        expect(sorted(psList(/^\$PolicyDetailFiles\s*=\s*@\(([^)]*)\)/m))).toEqual(sorted(POLICY_DETAIL_FILES));
    });

    it("has no commands/ leftovers", () => {
        expect(ps1).not.toMatch(/\$CommandsList|commands\/\$cmd|opencode\\command|"commands\/"/);
    });
});

// Runs install.sh in local mode (it reads files next to itself) and checks the
// files it writes, not only its file lists. Skipped where bash is unavailable.
describe.skipIf(process.platform === "win32")("install.sh writes complete skill files", () => {
    let target = "";
    beforeAll(() => {
        target = fs.mkdtempSync(path.join(os.tmpdir(), "asp-install-sh-"));
        execFileSync("bash", [path.join(root, "install.sh"), "--all", "--skills", "--target", target], { stdio: "pipe" });
    });
    afterAll(() => {
        if (target) fs.rmSync(target, { recursive: true, force: true });
    });
    const body = (id: string) => stripYamlFrontmatter(read(`skills/${id}/SKILL.md`)).trim();
    const written = (rel: string) => fs.readFileSync(path.join(target, rel), "utf-8").trim();

    it.each(skillIds)("Claude command for %s keeps the whole skill body", (id) => {
        expect(written(`.claude/commands/${id}.md`)).toBe(body(id));
    });

    it.each(skillIds)("Copilot prompt for %s keeps the whole skill body", (id) => {
        expect(written(`.github/prompts/${id}.prompt.md`)).toBe(body(id));
    });

    it("Codex AGENTS.md carries every skill body", () => {
        const agents = written("AGENTS.md");
        for (const id of skillIds) expect(agents).toContain(body(id));
    });

    it("installs every policy summary and detail file", () => {
        for (const f of POLICY_FILES) expect(fs.existsSync(path.join(target, "policies", f))).toBe(true);
        for (const f of POLICY_DETAIL_FILES) expect(fs.existsSync(path.join(target, "policies", "detail", f))).toBe(true);
    });
});

describe("policy list in the agent instructions", () => {
    const agentsTs = read("src/agents.ts");
    const blocks: Record<string, string> = { "src/agents.ts": agentsTs, "install.sh": sh, "install.ps1": ps1 };

    it.each(Object.keys(blocks))("%s names every policy file once", (file) => {
        const listed = [...blocks[file].matchAll(/^- policies\/([a-z0-9_]+\.yaml) [—-] /gm)].map((m) => m[1]);
        expect(sorted(listed)).toEqual(sorted(POLICY_FILES));
    });

    it("the three copies describe each policy with the same text", () => {
        const lines = (text: string) =>
            [...text.matchAll(/^- (policies\/[a-z0-9_]+\.yaml) [—-] (.+?)(?:"|`;)?$/gm)].map((m) => `${m[1]} ${m[2].trim()}`);
        expect(lines(sh)).toEqual(lines(agentsTs));
        expect(lines(ps1)).toEqual(lines(agentsTs));
    });
});

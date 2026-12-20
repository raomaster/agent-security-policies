# Migrating from 1.x to 2.0

2.0.0 is a major release because the structure of some policy files, the CWE Top 25 list, the OWASP LLM Top 10 numbering and the installed layout changed. Agents that read the files as text keep working; tools that parse the YAML, key on CWE `rank` or on LLM Top 10 IDs, or rely on the removed `commands/` files need the steps below.

## 1. Upgrade an existing installation

The installer never overwrites a file that already exists, so running it again only adds what is missing. To move an existing project to 2.0, first delete the files whose content changed. If you edited any of them, compare your copy with the new one before deleting it.

1. Rules and policies:

   ```bash
   rm -f policies/llm_security.yaml policies/owasp_masvs.yaml policies/cwe_top25.yaml
   rm -f AGENT_RULES.md AGENT_RULES_LITE.md   # only if you never edited them
   ```

2. If you installed the skills pack (`--skills` or `--all`), remove the 1.x `commands/` folder and the `security-review` skill, which was rewritten in 2.0:

   ```bash
   rm -rf commands/
   rm -f  skills/security-review/SKILL.md
   rm -f  .claude/commands/security-review.md               # Claude Code
   rm -f  .github/prompts/security-review.prompt.md         # Copilot
   rm -f  .opencode/skills/security-review/SKILL.md         # OpenCode
   rm -rf .opencode/command/                                # OpenCode, 1.x commands
   rm -f  .agent/skills/security-review/SKILL.md            # Antigravity
   ```

   For Codex, delete the section of `AGENTS.md` that starts at `<!-- skill:security-review -->` and ends before the next `<!-- skill:` marker (or at the end of the file).

   Claude Code and Copilot already have `checkpoint` and `rollback` from 1.x at the same paths (`.claude/commands/`, `.github/prompts/`). Their content is practically the same as the 2.0 skills, so you can keep them.

3. Run the installer again with the same flags you used before, for example:

   ```bash
   npx agent-security-policies@2 --agent claude --skills
   ```

   It adds `policies/owasp_agentic.yaml`, `policies/owasp_secure_headers.yaml`, `policies/detail/` and the skills that are missing, and writes the new versions of the files you deleted.

4. If you installed Aegis (`--aegis` or `--omo`), its 2.0 text lists the 10 skills in one table instead of separate skills and commands tables. The installer does not overwrite it, so if you never edited it:

   ```bash
   rm -f .claude/agents/aegis.md .opencode/agents/aegis.md
   ```

   and run the installer again with `--aegis` (Claude Code) or `--omo` (OpenCode). The 1.x text still works; only its commands table is out of date.

5. Optional: agent config files that already reference `AGENT_RULES.md` are skipped, so they keep the 1.x instruction text. It still works. To get the 2.0 text, which tells the agent to read a policy only when the task touches its topic and to open `policies/detail/` only for one item:
   - if the installer created the file (`CLAUDE.md`, `.github/copilot-instructions.md`, `.claude/rules/security.md`, `.agent/rules/security.md` or `AGENTS.md`) and you have not added your own content to it, delete it and run the installer again;
   - if you added your own content, or the installer appended to a file you already had, delete from the `<!-- agent-security-policies -->` marker up to the first `<!-- skill:` marker (in `AGENTS.md`) or the end of the file, then run the installer again.

## 2. Two-level policies

`llm_security.yaml`, `owasp_agentic.yaml`, `owasp_masvs.yaml` and `owasp_secure_headers.yaml` in `policies/` are now short summaries that an agent reads first. Each one has a top-level `detail:` key pointing to `policies/detail/<name>.yaml`, which holds the full guidance.

| File | 1.x structure | 2.0 summary | Full guidance |
|------|---------------|-------------|---------------|
| `llm_security.yaml` | `risks[].{id, name, controls[]}` | `risks[]`: list of quoted strings, `"LLM01 Prompt Injection: …"` | `policies/detail/llm_security.yaml`: `risks[].{id, id_2025, name, controls[]}`, all ten 2026 risks |
| `owasp_masvs.yaml` | `categories[].{id, name, checks[]}` | `controls[]`: list of quoted strings, `"MASVS-STORAGE-1: …"`; `legacy[]`: same, for MASVS-ARCH | `policies/detail/owasp_masvs.yaml`: `categories[].{id, name, description, controls[].{id, statement}, checks[]}` and `legacy[].{id, name, checks[]}` |
| `owasp_agentic.yaml` | new in 2.0 | `risks[]`: list of quoted strings, `"ASI01 Agent Goal Hijack: …"` | `policies/detail/owasp_agentic.yaml`: `risks[].{id, name, related_llm[], controls[]}` |
| `owasp_secure_headers.yaml` | new in 2.0 | `add[]`: unquoted `header \| severity \| value` items; `remove[]`: header names | `policies/detail/owasp_secure_headers.yaml`: `rules.<name>` per header (`header`, `recommended_value`, `cwe[]`, `items[]`), plus `rules.information_disclosure.headers_to_remove[]` |

Tools that parsed the 1.x files should read the detail file instead. The policy `version` field names the edition of the standard (`2026`, `2.1.0`); for Secure Headers, which has no editions, it is the date of the OWASP data (`2026-11-23`). The summary and detail of a policy always declare the same version.

## 3. OWASP LLM Top 10 2026

`llm_security.yaml` now follows the OWASP Top 10 for LLM Applications 2026, published on August 3, 2026. The list was renumbered, so a 1.x reference such as `(LLM03)` now points to a different risk. Re-map stored IDs with this table, or with the `id_2025` field in `policies/detail/llm_security.yaml`:

| 2026 | Risk | 2025 |
|------|------|------|
| LLM01 | Prompt Injection | LLM01 |
| LLM02 | Sensitive Information Disclosure | LLM02 |
| LLM03 | Excessive Agency | LLM06 |
| LLM04 | Supply Chain | LLM03 |
| LLM05 | Data and Model Poisoning | LLM04 |
| LLM06 | Unbounded Consumption | LLM10 |
| LLM07 | Misinformation | LLM09 |
| LLM08 | Hidden Context Exposure (broadens System Prompt Leakage) | LLM07 |
| LLM09 | Vector and Embedding Weaknesses | LLM08 |
| LLM10 | Improper Output Handling | LLM05 |

`policies/owasp_agentic.yaml` is new: the OWASP Top 10 for Agentic Applications 2026 (ASI01-ASI10), for code that builds or runs AI agents. Each risk lists the related LLM Top 10 2026 IDs.

## 4. MASVS

`owasp_masvs.yaml` now follows the 24 official MASVS 2.1.0 controls and adds MASVS-PRIVACY. MASVS 2.x has no architecture category, so `MASVS-ARCH` is kept under a separate top-level `legacy:` key in both files, outside the 24 controls; the three 1.x checks it carried are unchanged. The other 1.x checks are either covered by the new text or were carried over into the matching 2.1.0 category.

## 5. CWE Top 25

`cwe_top25.yaml`, the quick reference in `AGENT_RULES.md` and the line in `AGENT_RULES_LITE.md` now follow the official MITRE CWE Top 25 2025 list, released on December 11, 2025.

- **Left the list:** CWE-287, CWE-269, CWE-798, CWE-190, CWE-362, CWE-611, CWE-119. Their prevention entries are no longer in `cwe_top25.yaml`. CWE-287, CWE-798, CWE-362 and CWE-611 remain covered by the mandatory rules in `AGENT_RULES.md` (authentication, secrets, concurrency, XXE).
- **Joined the list:** CWE-787, CWE-120, CWE-121, CWE-122, CWE-284, CWE-639, CWE-770.
- **Rank:** most `rank` values moved. Re-map anything keyed by `rank` using the `cwe` field; data keyed by one of the seven CWEs that left has no 2.0 entry.

## 6. Commands are skills

`commands/` is no longer shipped. `security-review`, `checkpoint` and `rollback` are installed with the skills pack (`--skills`): Claude Code still gets them as slash commands in `.claude/commands/`, Copilot in `.github/prompts/`, OpenCode in `.opencode/skills/`, Antigravity in `.agent/skills/`, and Codex as sections of `AGENTS.md`. The installers no longer create `commands/` or `.opencode/command/`, and the `.gitignore` block no longer lists them. Section 1 lists the 1.x files to delete.

## 7. Using the repository as a git submodule

Projects that vendor this repository (for example as `modules/agent-security-policies`) should update the submodule to the 2.0.0 release commit (tagged `v2.0.0` when it is published), read summaries from `policies/` and details from `policies/detail/`, and drop any vendored copies of the policy files.

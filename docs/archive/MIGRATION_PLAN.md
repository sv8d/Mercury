# MERCURY — Migration Plan (Proposal)

**Status:** DRAFT for approval. No migration has been performed, and none will be without explicit approval.
**Date:** 2026-12-17
**Related:** [BROWSER_FOUNDATION_RESEARCH.md](BROWSER_FOUNDATION_RESEARCH.md) · [BROWSER_COMPARISON.md](BROWSER_COMPARISON.md) · [MERCURY_TARGET_ARCHITECTURE.md](MERCURY_TARGET_ARCHITECTURE.md)

---

## 1. Principles

1. **Never delete the old project or its data.** The current application, database, and CEF
   profile remain intact until the user explicitly retires them, and a backup exists for at
   least 30 days after acceptance.
2. **Backup before any change.** Every source file is copied and checksummed.
3. **Additive import only.** The target profile is new; nothing in the old app is modified by
   the import.
4. **Idempotent and verifiable.** The import can be re-run without duplicating data, and every
   item is counted and spot-checked.
5. **User-visible before destructive.** The user reviews the export and the dry run.
6. **No secret migration by default.** Cookies, sessions, and passwords are not copied
   between browser profiles. Users sign in again on the new browser.

---

## 2. Current state inventory (source)

### 2.1 MERCURY SQLite database (`mercury.db`)

Location today: the working directory of `mercury.exe` (in the existing deployment,
`E:\mercury_build2\Release\mercury.db`). This is itself a design flaw; the migration must
discover the file rather than assume a path.

| Table | Columns | Migration value |
|---|---|---|
| `meta` | key, value | Schema/version metadata; read for compatibility. |
| `settings` | key, value | Search engine, restore session, tab suspension, privacy toggles, DoH template. |
| `tabs` | id, url, title, group_id, private_mode | URLs/titles/groups for an optional “open my tabs once” import. |
| `groups` | id, name, color, collapsed | Tab-group names/colors if groups are imported. |
| `history_entries` | id, time, url, title | Browsing history (optional import; privacy decision). |
| `history_rules` | id, action (block/autodelete), domain, path | Block rules → paused sites; auto-delete rules need a user decision. |
| `history_state` | key (paused, temp_until, blocked), value | Pause state; migrate as a one-time setting for the new global pause. |
| `permissions` | origin, permission, allowed | Site permission exceptions; import only with a clear mapping. |
| `bookmarks` | id, title, url, created | Bookmarks. |

Note: `private_mode` rows are never persisted, so no private data is in the database.

### 2.2 CEF profile data

`%LOCALAPPDATA%\CEF\User Data` (default; shared with other CEF apps). Contains cookies,
cache, local storage, IndexedDB, GPU cache, etc.

- **Not migrated.** Cookies and storage are engine-specific and encrypted or keyed to the
  profile; copying them is unsupported and a security risk. Users sign in again.
- **Backed up** with the rest of the data before the old app is touched.
- The new browser must use its own per-user profile path (fixing the current singleton bug).

### 2.3 Legacy text files and config

`session.txt`, `history.txt`, `history_rules.txt`, `history_state.txt`, and `config/*.txt`
may exist next to the executable. The database is the source of truth, but the exporter
should record their presence and checksums; if the database lacks a category and a legacy
file exists, the exporter may merge it (with a flag).

### 2.4 Runtime state

Open tabs and the current session exist in `mercury.db` (`tabs` table) and in memory. The app
must be closed before export so the database is consistent.

---

## 3. Destination

A **new** MERCURY Firefox-based profile (per [MERCURY_TARGET_ARCHITECTURE.md](MERCURY_TARGET_ARCHITECTURE.md)).
Firefox owns its profile stores; MERCURY adds `mercury.db` for history-policy rules and
settings.

No destination profile exists yet. The migration will create a throwaway “scratch” profile
first, then a real one after acceptance.

---

## 4. Data migration decisions

| Data | Decision | Rationale |
|---|---|---|
| Bookmarks | **Migrate** (title, URL, date) | Lossless and useful. |
| History entries | **Offer** (default: user choice; privacy-sensitive) | Browsing history is personal; some users want it, some do not. |
| Open tabs | **Offer** (open once on first run, grouped by group) | Convenient, not essential. |
| Tab groups | **Migrate** if tabs are migrated | Names/colors preserved. |
| Search engine | **Migrate** if supported; otherwise map to closest | Small setting. |
| Restore-session / suspension settings | **Map to Firefox equivalents** | Firefox has its own session restore and tab unloading. |
| Privacy toggles | **Review individually** | Firefox's equivalent settings may differ; never silently weaken privacy. |
| History block rules | **Migrate to paused sites** | Same user intent: do not record. |
| History auto-delete rules | **Do not silently delete.** Show a list and ask: convert to paused site, or keep as a one-time cleanup? | Auto-delete implies deleting existing entries; migration must not destroy data without consent. |
| Global history pause | **Migrate as a paused state**, with a visible banner | Preserve intent. |
| Permission allow-list | **Import into Firefox site permissions** only for mapped permission names; report unmapped ones | Deny-by-default remains MERCURY's policy. |
| Cookies / logins / storage | **Do not migrate** | Unsupported, encrypted, and a security risk. |
| Downloads list | **Nothing to migrate** (session-only today) | Note in the report. |
| Extensions | **Nothing to migrate** (none today) | — |

---

## 5. Export design

**Tool:** a standalone read-only exporter (proposed `tools/mercury_exporter/`, C++17 +
vendored SQLite) that never writes to `mercury.db`.

**Outputs (versioned JSON, UTF-8):**

```
mercury-export-<timestamp>/
  manifest.json        # schema version, source db hash, app version, counts, export time
  bookmarks.json       # [{title,url,created}]
  history.jsonl        # [{time,url,title}] one per line (optional)
  tabs.json            # [{url,title,group_id,group_name,order}]
  groups.json          # [{id,name,color,collapsed}]
  settings.json        # [{key,value,importable:bool}]
  history_rules.json   # [{action,domain,path,proposed_target}]
  permissions.json     # [{origin,permission,allowed}]
  report.md            # human-readable summary + skipped/unknown rows
  SHA256SUMS
```

Rules:

- Open `mercury.db` with `SQLITE_OPEN_READONLY`; abort if it is locked by a running app
  (instruct the user to close MERCURY first).
- Normalize URLs; keep invalid rows in `report.md` rather than dropping them silently.
- Never export cookies, tokens, or private-tab data (there are none persisted).
- The export contains sensitive browsing data: store it in a restricted folder, do not commit
  it, and delete it after successful import (with the user's confirmation).

---

## 6. Import design

**Tool:** MERCURY first-run importer (Firefox fork JS module, parent process) plus a CLI mode
for testing.

- Reads a validated export directory; refuses mismatched schema versions.
- Writes through supported APIs in a scratch profile:
  - Bookmarks: Firefox bookmark JSON backup format or `PlacesUtils.bookmarks`.
  - History: `PlacesUtils.history.insert` with the original timestamps, or a bulk Places
    import in a transaction.
  - Tabs: opens them once in a dedicated window, or writes a sessionstore entry; opening once
    is safer and simpler.
  - Settings: mapped key by key; unknown keys are reported, not guessed.
  - Rules: inserts `history_site_rules` rows.
  - Permissions: `Services.perms` entries only for mapped names.
- Runs with a **dry-run** mode that produces the same report without writing.
- Is idempotent: each imported item carries a source key (e.g., `source:mercury:<hash>`), and
  a `meta` row records the completed import; re-running skips imported items.
- Never touches the source directory.

---

## 7. Verification

| Check | Method | Pass condition |
|---|---|---|
| Source integrity | SHA-256 before/after export | Unchanged source DB |
| Counts | manifest vs importer report | Bookmarks/history/rules counts match |
| Spot checks | 10 random URLs from each category opened inside MERCURY | Present with correct title/date |
| Duplicates | Query target stores by URL/time | No duplicate imports after two runs |
| Rules | Browse a paused site in a test profile | No visit recorded; cookie test passes |
| Settings | Compare mapped keys | Every key mapped or listed as skipped |
| Privacy | Cookie jar before/after | No site data copied |
| UI | Manual acceptance checklist | Tabs, bookmarks, history, settings visible |
| Rollback | Delete the scratch profile | Old app and DB unaffected |

---

## 8. Backup and recovery

**Before Phase 2 (export):**

1. Close MERCURY.
2. Copy `mercury.db`, the CEF profile directory, `config/`, and any legacy text files to
   `E:\mercury_backup\<timestamp>\`.
3. Generate `SHA256SUMS`; verify by re-reading.
4. Record the backup path in the migration report.

**Recovery:** restore the backup files to their original paths. The old app has no destructive
migration, so recovery is a plain copy-back. The new profile is disposable.

Backups are retained until 30 days after final acceptance and are deleted only with explicit
approval.

---

## 9. Phased execution plan

| Phase | Work | Gate / exit criteria | Estimate (person-weeks) |
|---|---|---|---|
| **M0. Approval** | Review research; approve foundation or send back | Written approval | 0 |
| **M1. Backup + inventory** | Backup, hashes, schema dump, data counts | Backup verified | 0.5 |
| **M2. Exporter** | Build CLI exporter, unit tests, dry run on the real DB | Golden output reviewed by user | 1–2 |
| **M3. Target skeleton** | Build the chosen fork on Windows; rebrand minimally; scratch profile | MERCURY window runs from source | 2–6 |
| **M4. Design system + shell** | MERCURY tokens, chrome, settings surface | Design review in the running app | 4–10 |
| **M5. History controls** | Policy service, rules UI, precedence, privacy tests | All §7.5 tests pass | 3–8 |
| **M6. Importer** | Dry run, then real import into scratch profile | Verification table passes | 2–4 |
| **M7. Acceptance** | Everyday use for 1–2 weeks; bug list | No blockers; user signs off | 2 |
| **M8. Cutover** | Install as default; old app kept | Old app/data untouched | 0.5 |
| **M9. Cleanup** | Only on explicit approval: retire old app, delete export | Written approval | 0 |

Total: roughly **15–33 person-weeks** for the recommended path, plus ongoing upstream
maintenance. Estimates are ranges, not commitments; the build bring-up (M3) is the least
certain.

---

## 10. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Target build cannot be brought up on this hardware | Medium | Blocks | Prove M3 before any product work; keep CEF app as fallback |
| Places patch corrupts the history DB | Low | Critical | Never test on the real profile; fixture DBs; transactional tests; backups |
| History pause accidentally affects cookies | Low | Critical (trust) | Separate code path; differential cookie tests; code review |
| Auto-delete rules delete data during migration | Low | High | Never auto-apply; explicit user choice; read-only source |
| Export leaks browsing history | Medium | High | Restricted folder; no commits; delete after import |
| Extension signing blocks the product | Medium | High | Spike before M8; document distribution mode |
| Upstream rebase breaks MERCURY UI | High | Medium | Small patch set; visual regression tests; ESR base |
| Performance below Chromium | Medium | High | Bake-off; budgets; profiling |
| Scope creep during migration | High | Medium | No new features between M1 and M6 |

---

## 11. Open questions for approval

1. Is browsing history imported, or only bookmarks/tabs? (Privacy choice.)
2. Are open tabs restored once, or does the new browser start clean?
3. What should happen to auto-delete history rules?
4. Keep the global history pause in the new product?
5. Which Firefox base: Zen, Floorp, or plain Firefox ESR?
6. Is MERCURY distributed publicly? This drives the GPL/MPL and add-on-signing decisions.
7. Where should the new MERCURY database live: profile directory or `%APPDATA%\MERCURY`?

---

## 12. Approval checklist

- [ ] Foundation approved (Firefox-based, or Chromium fallback after the bake-off)
- [ ] Performance bake-off plan and thresholds approved
- [ ] Migration scope approved (history/tabs/rules/permissions)
- [ ] Backup location approved
- [ ] Target base project approved (Zen/Floorp/other)
- [ ] No destructive step is scheduled without a second review

Until every box is checked, the existing MERCURY application and database remain untouched.

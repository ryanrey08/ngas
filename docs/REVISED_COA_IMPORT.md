# Revised Chart of Accounts: Excel import

How COA's object code workbook is brought into eNGAS's `rca_accounts` table, the
rules the import follows, and what the first import of the current workbook
produced. The API and the frontend wiring are in
[REVISED_COA_API_INTEGRATION.md](REVISED_COA_API_INTEGRATION.md).

The backend lives in `~/Desktop/backend/backend-api/backend-api` (Laravel 12,
PostgreSQL connection `engas`). Paths below are relative to it unless they
start with `src/`.

## 1. The source workbook

One sheet, **UACS Code**, with 1,035 data rows under one header row:

| Column | What it holds |
|---|---|
| Classification | Filled on every row. Names the classification (Assets, Liabilities, Equity, Revenue/Income, Expenses) |
| Sub-Class | Filled from the sub-class rows down, e.g. "Cash and Cash Equivalents" |
| Group | Filled from the group rows down, e.g. "Cash on Hand" |
| Object Code | Filled only on object code rows, e.g. "Cash - Collecting Officers" |
| UACS | 8-digit UACS code, e.g. `10101010` |
| Status | `Active`, `Inactive`, or blank |

A row's **level is the deepest filled name column** and its **title is that
column's text**:

| Level | Rows | UACS shape | Status in the file |
|---|---|---|---|
| 1 Classification | 5 | `X0000000` | always blank |
| 2 Sub-class | 30 | `XYY00000` | always blank |
| 3 Group | 106 | `XYYZZ000` | always blank |
| 4 Object code | 894 | `XYYZZNNN` | 834 Active, 60 Inactive |

So 141 rows (every heading row) have a NULL status. They are imported, and
their status stays NULL.

Findings in the file itself:

- **UACS `10401010` is used by 7 rows** (rows 135–141) with 7 different titles.
  None of them is imported; see section 7.
- 13 titles have trailing spaces and one has a double space. They are
  standardized (section 4) and the row is marked with an info note.
- 12 heading codes that object codes need are **not in the file**:
  `10207000`, `10399000`, `19900000`, `20103000`, `29999000`, `30201000`,
  `30401000`, `40602000`, `40699000`, `50209000`, `50216000`, `50402000`.
  The import never invents a heading, so the 23 object codes under them hang
  off the nearest heading that does exist and carry a warning.
- The rows are not in code order. The import keeps the file's order in
  `sort_order`, so the tree shows accounts the way COA lists them.

## 2. Column mapping

| Workbook | `rca_accounts` column | Notes |
|---|---|---|
| UACS | `uacs_code` (char 8) | Digits only; must be exactly 8 |
| UACS | `code` | Dashed form `1-01-01-010`, the code the existing chart already used. Headings use the same form (`1-00-00-000`, `1-01-00-000`, `1-01-01-000`) |
| deepest name column | `name` | Standardized text |
| deepest name column | `level` | 1–4 as above |
| first digit of UACS | `account_type_id` | The account type with that code (1 Assets … 5 Expenses) |
| Sub-Class | `sub_class` | Label kept for search and display |
| Group | `group_name` | Label kept for search and display |
| Status | `status` | `active`, `inactive`, or NULL |
| Status | `is_active` | Set from Status when the file gives one; left alone when it is blank |
| (computed) | `parent_id` | The nearest heading above it (section 5) |
| row number | `sort_order` | The file's order |

The original cells of every row are also kept, untouched, in
`rca_account_import_rows.raw`.

## 3. Schema and migrations

No table was duplicated: the existing `rca_accounts` table was extended, and
two tables were added for the import's own records.

**`database/migrations/engas/2026_12_14_000100_add_hierarchy_to_rca_accounts.php`**
adds to `rca_accounts`:

- `uacs_code` char(8), nullable. CHECK `^[0-9]{8}$`. Partial unique index
  where not NULL.
- `parent_id`, self foreign key, `ON DELETE RESTRICT`. CHECK that it is not
  its own parent.
- `level` smallint, nullable. CHECK 1–4.
- `status` varchar(20), nullable. CHECK `active`/`inactive`. **NULL means the
  source gave no status**, which is kept apart from `is_active`.
- `sub_class`, `group_name`: nullable, never blank.
- `sort_order` integer, default 0.
- Indexes `(parent_id, sort_order, id)` and `(level, sort_order)`.

It backfills `uacs_code` and `level = 4` for existing rows whose code is
already in dashed object-code form, unless two rows would share the result.
It is additive only; `down()` drops just these columns.

**`2026_12_14_000200_create_rca_account_imports_table.php`** creates:

- `rca_account_imports`: ULID id, `status` (`validated`/`completed`), source
  file name, sheet name, storage disk and path, `sha256`, size, uploader,
  committer, per-action counts, `null_status_count`, `warning_count`,
  `committed_at`.
- `rca_account_import_rows`: one row per spreadsheet row: `row_number`,
  `raw` (jsonb, the original cells), the standardized fields, `action`,
  `issues` (jsonb), `changes` (jsonb, field by field from/to) and
  `rca_account_id` (the account it produced or matched; a plain column, not
  a foreign key, so an import's history never blocks deleting an account).

Both were applied to the local database with `make migrate`. Nothing was
dropped or reset.

## 4. Standardization

Done in `app/Actions/Engas/RcaAccounts/Import/RcaImportRowParser.php`:

- Headers are matched ignoring case and spacing.
- Text: trimmed, inner runs of whitespace collapsed to one space. A change
  is noted on the row (`standardized_text`).
- UACS: spaces and dashes removed; a numeric cell read as `10101010.0` is
  reduced to its digits (`standardized_code`). Anything that is not then 8
  digits is `invalid_uacs`.
- Status: `Active`/`Inactive` in any case. Blank stays NULL
  (`null_status`, info). Any other word is `invalid_status` and the row is
  not imported.
- The code's shape must agree with the level the columns give
  (`code_level_mismatch` otherwise), and a name column may not be skipped
  (`incomplete_hierarchy`).

Titles are compared with `titleKey()`, which ignores case, whitespace and the
spacing around `-` and `/`. So "Cash - Collecting Officers" and
"Cash-Collecting Officers" are the same title; "Communication" and
"Communications" are not.

## 5. Matching and hierarchy rules

Done in `RcaImportPlanner` (read-only: it never writes).

**Matching is by code only, never by title.** A row matches an existing
account when its `uacs_code` is equal, or its dashed `code` is equal. Then:

| Situation | Action |
|---|---|
| No match | `insert` |
| One match, same account type, same title (by `titleKey`) | `update` with the changed fields, or `unchanged` |
| One match, different title | `conflict` (`title_mismatch`): left as it is, for a person to decide |
| One match, different account type | `conflict` (`account_type_mismatch`) |
| More than one existing account could match | `conflict` (`multiple_existing_matches`) |
| Same UACS twice in the file, same title | first kept, the rest `duplicate` |
| Same UACS twice in the file, different titles | every one of them `conflict` |
| Heading row whose title differs from the heading the other rows name | `conflict` (`heading_mismatch`) |
| UACS starts with a digit no account type has | `invalid` (`unknown_account_type`) |
| Any parser error | `invalid` |

**Parents.** A row's parent is the nearest heading above it by code
(object code → group → sub-class → classification) that is in the file and
kept, or already in the chart. If the immediate heading is missing the row
gets `parent_heading_missing` (warning) and uses the next one up. A row with
no heading at all would get `no_parent` and be a root; that does not happen
with the current file. Headings are planned before object codes, so a row
never hangs off a heading that is itself a conflict.

**Status.** A blank status never clears a status the chart already has.

## 6. The import flow

1. **Upload and validate** (`POST …/rca-account-imports`). The file is checked
   (`.xlsx`, up to 5 MB, up to 5,000 rows), **stored unchanged** on the private
   disk with its SHA-256, read, planned, and every row is saved with its
   action and reasons. **Nothing in `rca_accounts` changes.** Status
   `validated`.
2. **Preview.** The summary counts and the rows, filterable by action, "needs
   review", NULL status and search.
3. **Commit** (`POST …/{id}/commit`). In one transaction:
   - lock the import row, refuse (409) unless it is still `validated`;
   - `LOCK TABLE rca_accounts IN SHARE ROW EXCLUSIVE MODE`, so nothing changes
     the chart halfway;
   - re-read the stored file and **re-plan against the chart as it is now**
     (a preview that went stale cannot write stale data);
   - insert and update level by level (headings first), each through the
     normal audit event (`rca_account.created` / `rca_account.updated`);
   - save the final row actions and counts, mark the import `completed`.

   Any error rolls everything back.

**Safety:**

- Idempotent: importing the same file again gives 0 inserts, 0 updates.
- Never deletes an account. Accounts that are not in the file are not touched.
- Never overwrites blindly: a code whose title disagrees is a conflict, not
  an update.
- Conflicts, duplicates and invalid rows are never written.
- Committing twice is refused.
- The original file can be downloaded again (`GET …/{id}/file`).
- Permissions: `rca_accounts.view` to see imports, `rca_accounts.manage` to
  upload and commit. Auth and authorization were not changed otherwise.

From the command line (same code path, the original file is kept the same way):

```bash
docker compose exec app php artisan engas:import-rca-accounts /path/in/container/UACS.xlsx --user=ryan@ngas.local
```

```bash
docker compose exec app php artisan engas:import-rca-accounts /path/in/container/UACS.xlsx --user=ryan@ngas.local --commit
```

Without `--commit` it only validates and prints the summary.

## 7. Result of the first import (local database, 2026-12-14)

Import `01M9S7J2NWBVR93WF3E9VFW2Q5`, committed in 6.5 s:

| | Rows |
|---|---|
| Read | 1,035 |
| Inserted | 988 |
| Updated (seeded starter accounts matched by code) | 32 |
| Needs review (conflict) | 15 |
| Duplicate / invalid | 0 / 0 |
| NULL status (stored as NULL) | 141 |
| With warnings (`parent_heading_missing`) | 23 |

A verification script compared the workbook with the database afterwards:

- 1,020 accounts carry a UACS code from the file. Title, status and level match
  the file for every one.
- All 141 NULL-status rows have `status IS NULL`.
- 1,015 of 1,015 non-root accounts have the expected parent; 5 roots (the
  classifications).
- By level: 5 classifications, 30 sub-classes, 106 groups, 879 object codes
  (894 minus the 15 conflicts).
- No two accounts share a UACS code or a code.

A second validation of the same file (import `01M9S7KHQA1CJJ7Q8JZKNEFAGF`, left
uncommitted) planned 0 inserts, 0 updates, 1,020 unchanged and the same 15
conflicts.

### Rows for manual review

None of these was written. Each needs a person to confirm the right title,
then fix either the workbook or the chart and import again.

| Row | UACS | Title in the file | Why |
|---|---|---|---|
| 135–141 | 10401010 | Acquired/Forfeited Real Property; Aquaculture Produce; Forest Products; Land/Reclaimed Land; Levied Real Property; Merchandise Inventory; Seized/Distrained Personal Property | One code, seven titles. Each needs its own UACS code |
| 8 | 10102010 | Cash in Bank - Local Currency, Bangko Sentral ng Pilipinas | Chart (starter seed) has "Cash in Bank-Local Currency, Current Account" |
| 9 | 10102020 | Cash in Bank - Local Currency, Current Account | Chart has "Cash in Bank-Local Currency, Savings Account" |
| 74 | 10301020 | Notes Receivable | Chart has "Allowance for Impairment-Accounts Receivable" |
| 100 | 10302010 | Operating Lease Receivable | Chart has "Due from National Government Agencies" |
| 330 | 10605030 | Information and Communications Technology Equipment | Chart has "…Communication…" (spelling) |
| 727 | 40202010 | School Fees | Chart has "Clearance and Certification Fees" |
| 793 | 40601010 | Sale of Garnished/Confiscated/Abandoned/Seized Goods and Property | Chart has "Miscellaneous Income" |
| 808 | 50102010 | Personal Economic Relief Allowance (PERA) | Chart has "Personnel Economic Relief Allowance (PERA)" (spelling) |

Rows 8–793 clash with the **starter seed** (`RcaAccountSeeder`), whose GL
suffixes were never checked against COA's list. If COA's workbook is the
authority, correct those seeded accounts' names (Revised COA page → Edit) and
re-import: the rows will then match and update. Row 808 is likely a typo in
the workbook ("Personal"), so the chart's title may be the right one.

The 12 missing headings (section 1) are also worth raising with whoever
maintains the workbook.

## 8. Tests

| Suite | Result |
|---|---|
| `tests/Unit/Engas/RcaImportRowParserTest.php` | parser: headings, levels, codes, text, statuses |
| `tests/Feature/Engas/RcaAccountImportTest.php` | 10 tests on a small fixture workbook: upload previews every row and writes nothing; commit writes the hierarchy and keeps NULL statuses; conflicts and warnings are listed for review; an existing account is matched by code and updated, not duplicated; one with another title is left alone and flagged; a re-run is all unchanged and a commit happens once; a file that is not the list is refused; viewers read history and the file, only managers import; list/tree/breadcrumb; placing an account under a heading by hand, never under itself or an object code |
| Existing `RcaAccount*Test.php` | still pass; the audit expectation now includes the new fields |

All 25 import and parser tests pass. The full-suite results are in the thread
reply for this work.

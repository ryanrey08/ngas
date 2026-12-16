# Revised Chart of Accounts: API integration

The Revised COA page (`/coa/accounts`) and its Excel import talk to the real
eNGAS backend. This page lists the endpoints, their shapes and the frontend
wiring. How the import itself decides what to write is in
[REVISED_COA_IMPORT.md](REVISED_COA_IMPORT.md).

## Setup

The browser calls the same-origin proxy (`/api/backend`), which forwards to
`NGAS_BACKEND_API_URL` (`http://localhost:8080/api/v1/engas`) with the bearer
token from the `ngas_token` cookie. Authentication is unchanged.

These endpoints have **no mock data** on purpose (COA's list is not hardcoded
in the frontend). In mock mode, send them to the backend:

```env
NEXT_PUBLIC_API_MODE=mock
NEXT_PUBLIC_API_REAL_RESOURCES=chart-of-accounts
```

`.env.local` and `.env.example` now have this line. Restart `next dev` after
changing it. The older `/coa/accounts` mock endpoints that the journal account
pickers use are a different path and stay on mock data.

Backend side: run `make migrate` once to add the hierarchy columns and the
import tables.

## Permissions

| Permission | Allows |
|---|---|
| `rca_accounts.view` | List, tree, details, import history and rows, download an import's file |
| `rca_accounts.manage` | Create and edit accounts, upload and commit imports |

The page shows **Import Excel**, **New Account** and **Edit** only when
`userCan(user, "rca_accounts.manage")`. The backend checks both permissions on
every request regardless.

## Endpoints

Base: `/chart-of-accounts` (through the proxy:
`/api/backend/chart-of-accounts`). Errors are `application/problem+json`
(401, 403, 404, 409, 422 with `errors` per field).

### Accounts

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/rca-accounts` | Paginated list, search, filters, sort |
| `GET` | `/rca-accounts/tree` | Every account, lean, for the tree view |
| `GET` | `/rca-accounts/{id}` | One account with its ancestors and child count |
| `POST` | `/rca-accounts` | Create (201 + `Location`) |
| `PATCH` | `/rca-accounts/{id}` | Partial edit |
| `DELETE` | `/rca-accounts/{id}` | Unchanged; refused (409) when anything cites it, including a child account |

**List query** (`GET /rca-accounts`):

| Query | Meaning |
|---|---|
| `search` | Text in code, UACS code, name or description |
| `account_type_id` | One classification's accounts (1 Assets … 5 Expenses) |
| `level` | `1` classification, `2` sub-class, `3` group, `4` object code |
| `parent_id` | Direct children of one heading |
| `roots` | `1`: accounts with no parent |
| `status` | `active`, `inactive`, or `none` (NULL status) |
| `is_active`, `normal_balance`, `unmapped` | As before |
| `sort` | `code` (default), `name`, `level`, `sort_order` (COA's order); prefix `-` for descending |
| `page`, `per_page` | Pagination |

**Account shape** (list and details):

```json
{
  "id": 412,
  "account_type": { "id": 1, "code": "1", "name": "Assets", "normal_balance": "debit" },
  "code": "1-01-01-010",
  "uacs_code": "10101010",
  "name": "Cash - Collecting Officers",
  "description": null,
  "level": 4,
  "level_label": "Object code",
  "is_heading": false,
  "parent_id": 411,
  "parent": { "id": 411, "code": "1-01-01-000", "uacs_code": "10101000", "name": "Cash on Hand", "level": 3 },
  "ancestors": [
    { "id": 1, "code": "1-00-00-000", "uacs_code": "10000000", "name": "Assets", "level": 1 },
    { "id": 2, "code": "1-01-00-000", "uacs_code": "10100000", "name": "Cash and Cash Equivalents", "level": 2 },
    { "id": 411, "code": "1-01-01-000", "uacs_code": "10101000", "name": "Cash on Hand", "level": 3 }
  ],
  "sub_class": "Cash and Cash Equivalents",
  "group_name": "Cash on Hand",
  "status": "active",
  "is_active": true,
  "sort_order": 3,
  "mappings_count": 0,
  "children_count": 0,
  "created_at": "…",
  "updated_at": "…"
}
```

`ancestors` (top first) is only on `GET /{id}`. `status` is `null` when COA's
list gives none (every heading row). The UI shows it as "—", never as Active
or Inactive.

**Tree** (`GET /rca-accounts/tree`) returns `{"data": [...]}` with `id`,
`account_type_id`, `parent_id`, `level`, `code`, `uacs_code`, `name`,
`is_active`, `status`, `is_heading`, in COA's order. The frontend builds the
nested tree from `parent_id`. About 1,000 rows, roughly 150 KB.

**Create / edit body:**

| Field | Rules |
|---|---|
| `account_type_id` | Required on create |
| `code` | Required on create, up to 50, unique (case-insensitive) |
| `name` | Required on create, up to 255 |
| `description` | Optional, up to 2000, blank → null |
| `is_active` | Optional boolean |
| `parent_id` | Optional heading id, or null |
| `uacs_code` | Optional, exactly 8 digits, unique |

Parent rules (422 on `parent_id`): same account type; must be a heading (not
an object code); its level must be above the account's; never the account
itself or one of its descendants. The level comes from the UACS code if given,
otherwise from the parent.

### Imports

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/rca-account-imports` | Import history, newest first |
| `POST` | `/rca-account-imports` | Upload and validate (multipart, field `file`, `.xlsx`, max 5 MB). Writes no account. 201 + `Location` |
| `GET` | `/rca-account-imports/{id}` | One import's summary |
| `GET` | `/rca-account-imports/{id}/rows` | The rows, paginated |
| `POST` | `/rca-account-imports/{id}/commit` | Write the accepted rows in one transaction. 409 `rca_account_import_committed` if already committed |
| `GET` | `/rca-account-imports/{id}/file` | Download the original workbook |

Ids are ULIDs. A file that is not the object code list (wrong headings, no
rows, too many rows) gets 422 on `file` with the reason.

**Import shape:**

```json
{
  "id": "01M9S7J2NWBVR93WF3E9VFW2Q5",
  "status": "completed",
  "status_label": "Completed",
  "source_name": "UACS Code.xlsx",
  "sheet_name": "UACS Code",
  "sha256": "…",
  "size_bytes": 61234,
  "uploaded_by": { "id": 1, "name": "Ryan" },
  "committed_by": { "id": 1, "name": "Ryan" },
  "summary": {
    "total_rows": 1035,
    "insert": 988,
    "update": 32,
    "unchanged": 0,
    "conflict": 15,
    "duplicate": 0,
    "invalid": 0,
    "null_status": 141,
    "with_warnings": 23,
    "needs_review": 15,
    "importable": 1020
  },
  "committed_at": "2026-12-14T…",
  "created_at": "2026-12-14T…",
  "updated_at": "2026-12-14T…"
}
```

`status` is `validated` (preview, nothing written) or `completed`. Before a
commit the counts are the plan; after, they are what was written (the plan is
recomputed at commit time).

**Rows query:** `action` (`insert`, `update`, `unchanged`, `conflict`,
`duplicate`, `invalid`), `review=1` (conflict + duplicate + invalid),
`null_status=1` (the Status cell was blank), `search` (code or title), `page`,
`per_page`. Rows come in spreadsheet order.

**Row shape:**

```json
{
  "id": 812,
  "row_number": 135,
  "raw": { "Classification": "Assets", "Sub-Class": "Inventories", "Group": "Inventory Held for Sale", "Object Code": "Acquired/Forfeited Real Property", "UACS": "10401010", "Status": "Active" },
  "uacs_code": "10401010",
  "code": "1-04-01-010",
  "title": "Acquired/Forfeited Real Property",
  "level": 4,
  "level_label": "Object code",
  "classification": "Assets",
  "sub_class": "Inventories",
  "group_name": "Inventory Held for Sale",
  "status": "active",
  "parent_uacs_code": "10401000",
  "action": "conflict",
  "action_label": "Conflict",
  "needs_review": true,
  "issues": [
    { "severity": "error", "code": "duplicate_code", "message": "UACS 10401010 is used by 7 rows with different titles (…)" }
  ],
  "changes": null,
  "rca_account_id": null
}
```

`issues[].severity` is `error` (row not written), `warning` (written, worth a
look) or `info` (e.g. `null_status`, `standardized_text`). `changes` is
`{ field: { from, to } }` for updates.

## Frontend wiring

All calls go through the single RTK Query slice. New files:

| File | What |
|---|---|
| `src/services/api/endpoints/rcaApi.ts` | Endpoints, injected into `baseApi` |
| `src/features/coa/rcaTypes.ts` | Types, level labels, `rcaStatusLabel` (null → "—") |
| `src/features/coa/components/ChartOfAccountsView.tsx` | The page (rewritten, same design) |
| `src/features/coa/components/RcaAccountFormModal.tsx` | Create / edit |
| `src/features/coa/components/RcaImportModal.tsx` | Upload, preview, commit, history |

Also changed: `src/features/auth/types.ts` (the two permissions),
`src/services/api/apiTags.ts` (`RcaAccount`, `RcaImport` tags),
`.env.local`, `.env.example`.

Hooks:

| Hook | Endpoint |
|---|---|
| `useGetRcaTreeQuery` | `GET /rca-accounts/tree` |
| `useGetRcaAccountsQuery(query)` | `GET /rca-accounts` |
| `useGetRcaAccountQuery(id)` | `GET /rca-accounts/{id}` |
| `useCreateRcaAccountMutation`, `useUpdateRcaAccountMutation` | `POST`, `PATCH` |
| `useGetRcaImportsQuery`, `useGetRcaImportQuery(id)`, `useGetRcaImportRowsQuery(query)` | Import reads |
| `useUploadRcaImportMutation(file)` | `POST /rca-account-imports` (`FormData`) |
| `useCommitRcaImportMutation(id)` | `POST /{id}/commit` |

Cache: creating or editing an account refreshes the list and tree. A commit
refreshes every cached account, the tree and the import history. Nothing is
updated optimistically.

### The page

- **Tree view** (no filters): classifications expanded, sub-classes and groups
  collapsible, COA's order.
- **Filtered list** (any search or filter): server-paginated, 50 a page,
  sortable by code, title and level, with Description and Parent Account
  columns. Filters: classification, level, status
  (Active, Inactive, No status).
- **Details panel**: breadcrumb of ancestors (each clickable), sub-accounts,
  UACS code, status, description.
- Loading, empty and error (with retry) states in each view.
- **Import Excel** opens the import dialog: choose a file, Upload & Validate,
  read the counts and the rows (tabs: Needs review, New, Updates, Blank
  status, All), then Commit. Recent imports are listed and can be reopened.
  Rows that need review are never written.

The original workbook is kept on the backend and served at
`GET /rca-account-imports/{id}/file`. The page has no download button for it:
the proxy returns text bodies, so a binary download through it would be
corrupted.

## The other Revised COA tabs (added 2026-12-16)

Every tab of the Revised COA module now reads and writes the backend. No tab
uses mock data any more; all of them sit under `/chart-of-accounts`, which
`NEXT_PUBLIC_API_REAL_RESOURCES=chart-of-accounts` already sends to the
backend in mock mode.

| Tab | Backend | Permissions (view / manage) |
|---|---|---|
| Account Groups | `/account-groups` | `account_groups.view` / `.manage` |
| Account Classes | `/account-classifications` | `account_classifications.view` / `.manage` |
| Account Types | `/account-types` | `account_types.view` / `.manage` |
| COA Mapping | `/coa-mappings` (+ `/accounts` read for the legacy-account picker) | `coa_mappings.view` / `.manage` |
| History / Audit Trail | `/audit-logs` (read-only) | `coa_audit_logs.view` |

Each tab has search and filters (sent to the backend), server pagination (25
a page), loading, empty and error-with-retry states, CSV export of the current
page, and, for users with the manage permission, **New**, **Edit** and
**Delete**. 422 errors appear under their fields; a 409 on delete (record in
use, or a system class/group) is shown as the backend's reason. System
classes and groups cannot be deleted or deactivated from the UI.

- **Account Groups**: filter by class and status; parent group picker lists
  groups of the same class.
- **Account Classes**: filter by account type and status.
- **Account Types**: code, name, normal balance, description, sort order.
- **COA Mapping**: legacy account → RCA account with effective from/to; the
  status is Current, Scheduled or Closed. Filter "In force today". The RCA
  picker lists only active, non-heading accounts.
- **History**: filter by record kind, action, date range and text; click a row
  to see the before/after of each changed field.

The Chart of Accounts tab also gained **Delete** in the details panel
(`DELETE /rca-accounts/{id}`), disabled while the account has sub-accounts or
mappings (the backend answers 409 `rca_account_in_use` in that case anyway).

Writes are never optimistic. Every write refetches its own list and the audit
trail; editing a type or class also refetches the lists that display it.

New files: `src/services/api/endpoints/coaRefApi.ts`,
`src/features/coa/coaRefTypes.ts`, and in `src/features/coa/components/`:
`CoaRefShared.tsx`, `AccountTypesView.tsx`, `AccountClassesView.tsx`,
`AccountGroupsView.tsx`, `CoaMappingView.tsx`, `CoaHistoryView.tsx`. Changed:
`coa/[tab]/page.tsx` (routes the tabs), `config/modules.ts` (New buttons),
`apiTags.ts`, `auth/types.ts` (permissions), `rcaApi.ts` (delete, audit tag),
`ChartOfAccountsView.tsx` (delete).

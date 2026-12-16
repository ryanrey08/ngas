/**
 * Revised Chart of Accounts as the eNGAS backend serves it
 * (`/chart-of-accounts/rca-accounts`, `/chart-of-accounts/rca-account-imports`).
 * Shapes mirror RcaAccountResource, RcaAccountImportResource and RcaAccountImportRowResource.
 * See docs/REVISED_COA_API_INTEGRATION.md.
 */

/** 1 Classification, 2 Sub-Class, 3 Group, 4 Object Code; null for an account entered outside the hierarchy. */
export type RcaLevel = 1 | 2 | 3 | 4;

/** COA's own status. `null` = the source list gave none (its heading rows) — shown as "—", never guessed. */
export type RcaStatus = "active" | "inactive" | null;

export const RCA_LEVEL_LABELS: Record<RcaLevel, string> = { 1: "Classification", 2: "Sub-Class", 3: "Group", 4: "Object Code" };

export interface RcaAccountType {
  id: number;
  code: string;
  name: string;
  normal_balance: "debit" | "credit";
}

export interface RcaAccountRef {
  id: number;
  code: string;
  uacs_code: string | null;
  name: string;
  level: RcaLevel | null;
}

export interface RcaAccount {
  id: number;
  account_type: RcaAccountType | null;
  code: string;
  uacs_code: string | null;
  name: string;
  description: string | null;
  level: RcaLevel | null;
  level_label: string | null;
  is_heading: boolean;
  parent_id: number | null;
  parent: RcaAccountRef | null;
  /** Only on the single-account read: top heading first. */
  ancestors?: RcaAccountRef[];
  sub_class: string | null;
  group_name: string | null;
  status: RcaStatus;
  sort_order: number;
  is_active: boolean;
  mappings_count?: number;
  children_count?: number;
  created_at: string;
  updated_at: string;
}

/** One node of `GET /rca-accounts/tree`. */
export interface RcaTreeNode {
  id: number;
  account_type_id: number;
  parent_id: number | null;
  level: RcaLevel | null;
  code: string;
  uacs_code: string | null;
  name: string;
  is_active: boolean;
  status: RcaStatus;
  is_heading: boolean;
}

export type RcaSortField = "code" | "name" | "level" | "sort_order";

export interface RcaAccountQuery {
  page?: number;
  perPage?: number;
  search?: string;
  accountTypeId?: number;
  /** "none" = NULL status rows */
  status?: "active" | "inactive" | "none";
  level?: RcaLevel;
  parentId?: number;
  sort?: RcaSortField;
  order?: "asc" | "desc";
}

export interface RcaAccountInput {
  account_type_id: number;
  code: string;
  name: string;
  description?: string | null;
  is_active?: boolean;
  parent_id?: number | null;
  uacs_code?: string | null;
}

export type RcaImportAction = "insert" | "update" | "unchanged" | "conflict" | "duplicate" | "invalid";

export interface RcaImportSummary {
  total_rows: number;
  insert: number;
  update: number;
  unchanged: number;
  conflict: number;
  duplicate: number;
  invalid: number;
  null_status: number;
  with_warnings: number;
  needs_review: number;
  importable: number;
}

export interface RcaImport {
  id: string;
  status: "validated" | "completed";
  status_label: string;
  source_name: string;
  sheet_name: string | null;
  sha256: string;
  size_bytes: number;
  uploaded_by?: { id: string; name: string } | null;
  committed_by?: { id: string; name: string } | null;
  summary: RcaImportSummary;
  committed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RcaImportIssue {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
}

export interface RcaImportRow {
  id: number;
  row_number: number;
  raw: Record<string, string | null>;
  uacs_code: string | null;
  code: string | null;
  title: string | null;
  level: RcaLevel | null;
  level_label: string | null;
  classification: string | null;
  sub_class: string | null;
  group_name: string | null;
  status: "active" | "inactive" | null;
  parent_uacs_code: string | null;
  action: RcaImportAction;
  action_label: string;
  needs_review: boolean;
  issues: RcaImportIssue[];
  changes: Record<string, { from: unknown; to: unknown }> | null;
  rca_account_id: number | null;
}

export interface RcaImportRowQuery {
  id: string;
  page?: number;
  perPage?: number;
  action?: RcaImportAction;
  review?: boolean;
  nullStatus?: boolean;
  search?: string;
}

/** Display text for COA's status: NULL is shown as "—" (not given by the source), never as Active/Inactive. */
export function rcaStatusLabel(status: RcaStatus): string {
  return status === "active" ? "Active" : status === "inactive" ? "Inactive" : "—";
}

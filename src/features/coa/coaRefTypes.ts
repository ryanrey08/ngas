/**
 * The chart of accounts' reference tables as the eNGAS backend serves them under
 * `/chart-of-accounts`: account types, account classifications ("Account Classes" tab),
 * account groups, COA mappings and the COA audit trail. Shapes mirror the backend's
 * AccountTypeResource, AccountClassificationResource, AccountGroupResource, CoaMappingResource,
 * CoaAuditLogResource and AccountResource. See docs/REVISED_COA_API_INTEGRATION.md.
 */

export type NormalBalance = "debit" | "credit";

export interface AccountTypeRef {
  id: number;
  code: string;
  name: string;
  normal_balance: NormalBalance;
}

export interface CodeNameRef {
  id: number;
  code: string;
  name: string;
}

export interface AccountType {
  id: number;
  code: string;
  name: string;
  normal_balance: NormalBalance;
  normal_balance_label: string;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AccountTypeInput {
  code: string;
  name: string;
  normal_balance: NormalBalance;
  description?: string | null;
  sort_order?: number;
}

export interface AccountClassification {
  id: number;
  account_type: AccountTypeRef | null;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  /** Seeded by the system: cannot be deleted or deactivated (409). */
  is_system: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AccountClassificationInput {
  account_type_id: number;
  code: string;
  name: string;
  description?: string | null;
  is_active?: boolean;
  sort_order?: number;
}

export interface AccountGroup {
  id: number;
  account_classification: (CodeNameRef & { account_type: AccountTypeRef | null }) | null;
  parent: CodeNameRef | null;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  is_system: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AccountGroupInput {
  account_classification_id: number;
  parent_id?: number | null;
  code: string;
  name: string;
  description?: string | null;
  is_active?: boolean;
  sort_order?: number;
}

/** An agency (legacy) general ledger account, `GET /chart-of-accounts/accounts`. Only the fields the mapping screen uses. */
export interface LedgerAccount {
  id: number;
  code: string;
  name: string;
  account_classification: (CodeNameRef & { account_type: AccountTypeRef | null }) | null;
  account_group: CodeNameRef | null;
  is_active: boolean;
  is_postable: boolean;
}

export interface CoaMapping {
  id: number;
  account: (CodeNameRef & { account_classification: CodeNameRef | null; account_group: CodeNameRef | null; account_type: AccountTypeRef | null }) | null;
  rca_account: (CodeNameRef & { is_active: boolean; account_type: AccountTypeRef | null }) | null;
  /** YYYY-MM-DD */
  effective_from: string;
  /** YYYY-MM-DD; null = still in force. */
  effective_to: string | null;
  is_open_ended: boolean;
  is_current: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoaMappingInput {
  account_id: number;
  rca_account_id: number;
  effective_from: string;
  effective_to?: string | null;
  description?: string | null;
}

export type CoaAuditSubject = "account_type" | "account_classification" | "account_group" | "account" | "rca_account" | "coa_mapping";
export type CoaAuditAction = "created" | "updated" | "deleted";

export const COA_AUDIT_SUBJECT_LABELS: Record<CoaAuditSubject, string> = {
  account_type: "Account Type",
  account_classification: "Account Class",
  account_group: "Account Group",
  account: "Account",
  rca_account: "RCA Account",
  coa_mapping: "COA Mapping",
};

export const COA_AUDIT_ACTION_LABELS: Record<CoaAuditAction, string> = { created: "Created", updated: "Updated", deleted: "Deleted" };

export interface CoaAuditLog {
  id: number;
  action: CoaAuditAction;
  action_label: string;
  record: {
    type: CoaAuditSubject;
    type_label: string;
    id: number;
    code: string | null;
    name: string | null;
    exists: boolean | null;
  };
  user: { id: string; name: string; email: string } | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  /** Updates only: field → { old, new }. An empty JSON array (`[]`) for created/deleted. */
  changes: Record<string, { old: unknown; new: unknown }> | unknown[];
  remarks: string | null;
  event_id: string | null;
  created_at: string;
}

/** Common list query for these tables. Empty values are not sent. */
export interface CoaRefQuery {
  page?: number;
  perPage?: number;
  search?: string;
}

import type {
  NormalBalance,
  AccountClassification,
  AccountClassificationInput,
  AccountGroup,
  AccountGroupInput,
  AccountType,
  AccountTypeInput,
  CoaAuditAction,
  CoaAuditLog,
  CoaAuditSubject,
  CoaMapping,
  CoaMappingInput,
  CoaRefQuery,
  LedgerAccount,
} from "@/features/coa/coaRefTypes";
import { api } from "../baseApi";
import { LIST, listTags, type Tag } from "../apiTags";
import type { Envelope, Paginated } from "../apiTypes";

/**
 * The Revised COA module's reference tabs, backed by the eNGAS backend under `/chart-of-accounts`
 * (auth:engas). In mock mode these go to the backend because `chart-of-accounts` is listed in
 * NEXT_PUBLIC_API_REAL_RESOURCES. None of the writes are optimistic: each refetches the lists
 * it touches and the audit trail.
 */
const BASE = "/chart-of-accounts";

type Param = string | number | boolean | null | undefined;
const clean = (q: Record<string, Param>) =>
  Object.fromEntries(
    Object.entries(q)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => [k, typeof v === "boolean" ? (v ? "1" : "0") : String(v).trim()]),
  );

const base = (q: CoaRefQuery) => ({ page: q.page, per_page: q.perPage, search: q.search?.trim() || undefined });

const AUDIT: Tag = { type: "CoaAuditLog", id: LIST };

export interface AccountTypeQuery extends CoaRefQuery {
  normalBalance?: NormalBalance;
}
export interface AccountClassificationQuery extends CoaRefQuery {
  accountTypeId?: number;
  isActive?: boolean;
}
export interface AccountGroupQuery extends CoaRefQuery {
  accountClassificationId?: number;
  accountTypeId?: number;
  isActive?: boolean;
}
export interface LedgerAccountQuery extends CoaRefQuery {
  isActive?: boolean;
  accountGroupId?: number;
  accountClassificationId?: number;
  accountTypeId?: number;
}
export interface CoaMappingQuery extends CoaRefQuery {
  /** true: only mappings in force today. */
  current?: boolean;
  rcaAccountId?: number;
  accountId?: number;
}
export interface CoaAuditLogQuery extends CoaRefQuery {
  recordType?: CoaAuditSubject;
  recordId?: number;
  action?: CoaAuditAction;
  /** YYYY-MM-DD */
  from?: string;
  /** YYYY-MM-DD */
  to?: string;
}

export const coaRefApi = api.injectEndpoints({
  endpoints: (build) => ({
    // ── Account types ──────────────────────────────────────────────────────────
    getAccountTypes: build.query<Paginated<AccountType>, AccountTypeQuery>({
      query: (q) => ({ url: `${BASE}/account-types`, params: clean({ ...base(q), normal_balance: q.normalBalance }) }),
      providesTags: (r) => listTags("AccountType", r?.data, (t) => String(t.id)),
    }),
    createAccountType: build.mutation<AccountType, AccountTypeInput>({
      query: (body) => ({ url: `${BASE}/account-types`, method: "POST", body }),
      transformResponse: (r: Envelope<AccountType>) => r.data,
      invalidatesTags: (r) => (r ? [{ type: "AccountType", id: LIST }, AUDIT] : []),
    }),
    updateAccountType: build.mutation<AccountType, { id: number; patch: Partial<AccountTypeInput> }>({
      query: ({ id, patch }) => ({ url: `${BASE}/account-types/${id}`, method: "PATCH", body: patch }),
      transformResponse: (r: Envelope<AccountType>) => r.data,
      // A type's name and side are shown on classes, groups, RCA accounts and mappings.
      invalidatesTags: (r) => (r ? ["AccountType", "AccountClassification", "AccountGroup", "RcaAccount", "CoaMapping", AUDIT] : []),
    }),
    deleteAccountType: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/account-types/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, e) => (e ? [] : ["AccountType", AUDIT]),
    }),

    // ── Account classifications ("Account Classes") ───────────────────────────
    getAccountClassifications: build.query<Paginated<AccountClassification>, AccountClassificationQuery>({
      query: (q) => ({ url: `${BASE}/account-classifications`, params: clean({ ...base(q), account_type_id: q.accountTypeId, is_active: q.isActive }) }),
      providesTags: (r) => listTags("AccountClassification", r?.data, (c) => String(c.id)),
    }),
    createAccountClassification: build.mutation<AccountClassification, AccountClassificationInput>({
      query: (body) => ({ url: `${BASE}/account-classifications`, method: "POST", body }),
      transformResponse: (r: Envelope<AccountClassification>) => r.data,
      invalidatesTags: (r) => (r ? [{ type: "AccountClassification", id: LIST }, AUDIT] : []),
    }),
    updateAccountClassification: build.mutation<AccountClassification, { id: number; patch: Partial<AccountClassificationInput> }>({
      query: ({ id, patch }) => ({ url: `${BASE}/account-classifications/${id}`, method: "PATCH", body: patch }),
      transformResponse: (r: Envelope<AccountClassification>) => r.data,
      invalidatesTags: (r) => (r ? ["AccountClassification", "AccountGroup", "LedgerAccount", "CoaMapping", AUDIT] : []),
    }),
    deleteAccountClassification: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/account-classifications/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, e) => (e ? [] : ["AccountClassification", AUDIT]),
    }),

    // ── Account groups ─────────────────────────────────────────────────────────
    getAccountGroups: build.query<Paginated<AccountGroup>, AccountGroupQuery>({
      query: (q) =>
        ({
          url: `${BASE}/account-groups`,
          params: clean({ ...base(q), account_classification_id: q.accountClassificationId, account_type_id: q.accountTypeId, is_active: q.isActive }),
        }),
      providesTags: (r) => listTags("AccountGroup", r?.data, (g) => String(g.id)),
    }),
    createAccountGroup: build.mutation<AccountGroup, AccountGroupInput>({
      query: (body) => ({ url: `${BASE}/account-groups`, method: "POST", body }),
      transformResponse: (r: Envelope<AccountGroup>) => r.data,
      invalidatesTags: (r) => (r ? [{ type: "AccountGroup", id: LIST }, AUDIT] : []),
    }),
    updateAccountGroup: build.mutation<AccountGroup, { id: number; patch: Partial<AccountGroupInput> }>({
      query: ({ id, patch }) => ({ url: `${BASE}/account-groups/${id}`, method: "PATCH", body: patch }),
      transformResponse: (r: Envelope<AccountGroup>) => r.data,
      invalidatesTags: (r) => (r ? ["AccountGroup", "LedgerAccount", "CoaMapping", AUDIT] : []),
    }),
    deleteAccountGroup: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/account-groups/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, e) => (e ? [] : ["AccountGroup", AUDIT]),
    }),

    // ── Agency (legacy) accounts: read-only here, for the mapping picker ──────
    getLedgerAccounts: build.query<Paginated<LedgerAccount>, LedgerAccountQuery>({
      query: (q) => ({ url: `${BASE}/accounts`, params: clean({ ...base(q), is_active: q.isActive, account_group_id: q.accountGroupId, account_classification_id: q.accountClassificationId, account_type_id: q.accountTypeId }) }),
      providesTags: (r) => listTags("LedgerAccount", r?.data, (a) => String(a.id)),
    }),

    // ── COA mappings ───────────────────────────────────────────────────────────
    getCoaMappings: build.query<Paginated<CoaMapping>, CoaMappingQuery>({
      query: (q) =>
        ({
          url: `${BASE}/coa-mappings`,
          params: clean({ ...base(q), current: q.current || undefined, rca_account_id: q.rcaAccountId, account_id: q.accountId }),
        }),
      providesTags: (r) => listTags("CoaMapping", r?.data, (m) => String(m.id)),
    }),
    createCoaMapping: build.mutation<CoaMapping, CoaMappingInput>({
      query: (body) => ({ url: `${BASE}/coa-mappings`, method: "POST", body }),
      transformResponse: (r: Envelope<CoaMapping>) => r.data,
      // RCA accounts show how many mappings cite them.
      invalidatesTags: (r) => (r ? [{ type: "CoaMapping", id: LIST }, "RcaAccount", AUDIT] : []),
    }),
    updateCoaMapping: build.mutation<CoaMapping, { id: number; patch: Partial<CoaMappingInput> }>({
      query: ({ id, patch }) => ({ url: `${BASE}/coa-mappings/${id}`, method: "PATCH", body: patch }),
      transformResponse: (r: Envelope<CoaMapping>) => r.data,
      invalidatesTags: (r) => (r ? ["CoaMapping", "RcaAccount", AUDIT] : []),
    }),
    deleteCoaMapping: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/coa-mappings/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, e) => (e ? [] : ["CoaMapping", "RcaAccount", AUDIT]),
    }),

    // ── Audit trail (read-only) ────────────────────────────────────────────────
    getCoaAuditLogs: build.query<Paginated<CoaAuditLog>, CoaAuditLogQuery>({
      query: (q) =>
        ({
          url: `${BASE}/audit-logs`,
          params: clean({ ...base(q), record_type: q.recordType, record_id: q.recordId, action: q.action, from: q.from, to: q.to }),
        }),
      providesTags: (r) => listTags("CoaAuditLog", r?.data, (l) => String(l.id)),
    }),
  }),
});

export const {
  useGetAccountTypesQuery,
  useCreateAccountTypeMutation,
  useUpdateAccountTypeMutation,
  useDeleteAccountTypeMutation,
  useGetAccountClassificationsQuery,
  useCreateAccountClassificationMutation,
  useUpdateAccountClassificationMutation,
  useDeleteAccountClassificationMutation,
  useGetAccountGroupsQuery,
  useCreateAccountGroupMutation,
  useUpdateAccountGroupMutation,
  useDeleteAccountGroupMutation,
  useGetLedgerAccountsQuery,
  useGetCoaMappingsQuery,
  useCreateCoaMappingMutation,
  useUpdateCoaMappingMutation,
  useDeleteCoaMappingMutation,
  useGetCoaAuditLogsQuery,
} = coaRefApi;

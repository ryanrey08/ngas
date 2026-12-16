import type {
  RcaAccount,
  RcaAccountInput,
  RcaAccountQuery,
  RcaImport,
  RcaImportRow,
  RcaImportRowQuery,
  RcaTreeNode,
} from "@/features/coa/rcaTypes";
import { api } from "../baseApi";
import { LIST, listTags, type Tag } from "../apiTags";
import type { Envelope, Paginated } from "../apiTypes";

/**
 * The Revised Chart of Accounts, backed by the eNGAS backend (rca_accounts) — these endpoints
 * EXIST. In mock mode add `chart-of-accounts` to NEXT_PUBLIC_API_REAL_RESOURCES so they go to
 * the backend; there is deliberately no mock copy of COA's list in the frontend.
 */
const BASE = "/chart-of-accounts";
/** The COA audit trail (History tab) records every account change. */
const AUDIT: Tag = { type: "CoaAuditLog", id: LIST };

const clean = (q: Record<string, string | number | boolean | undefined>) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, typeof v === "boolean" ? (v ? "1" : "0") : String(v)]));

export const rcaApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** `GET /chart-of-accounts/rca-accounts/tree` — every account, list order, for the hierarchy view. */
    getRcaTree: build.query<RcaTreeNode[], void>({
      query: () => `${BASE}/rca-accounts/tree`,
      transformResponse: (r: Envelope<RcaTreeNode[]>) => r.data,
      providesTags: [{ type: "RcaAccount", id: LIST }],
      keepUnusedDataFor: 600,
    }),
    /** `GET /chart-of-accounts/rca-accounts` — paginated, searchable, filterable, sortable. */
    getRcaAccounts: build.query<Paginated<RcaAccount>, RcaAccountQuery>({
      query: (q) => ({
        url: `${BASE}/rca-accounts`,
        params: clean({
          page: q.page,
          per_page: q.perPage,
          search: q.search?.trim() || undefined,
          account_type_id: q.accountTypeId,
          status: q.status,
          level: q.level,
          parent_id: q.parentId,
          sort: q.sort ? `${q.order === "desc" ? "-" : ""}${q.sort}` : undefined,
        }),
      }),
      providesTags: (r) => listTags("RcaAccount", r?.data, (a) => String(a.id)),
    }),
    /** `GET /chart-of-accounts/rca-accounts/{id}` — with parent, ancestors and counts. */
    getRcaAccount: build.query<RcaAccount, number>({
      query: (id) => `${BASE}/rca-accounts/${id}`,
      transformResponse: (r: Envelope<RcaAccount>) => r.data,
      providesTags: (_r, _e, id) => [{ type: "RcaAccount", id: String(id) }],
    }),
    /** `POST /chart-of-accounts/rca-accounts` — not optimistic: refetches the tree and lists. */
    createRcaAccount: build.mutation<RcaAccount, RcaAccountInput>({
      query: (body) => ({ url: `${BASE}/rca-accounts`, method: "POST", body }),
      transformResponse: (r: Envelope<RcaAccount>) => r.data,
      invalidatesTags: (r) => (r ? [{ type: "RcaAccount", id: LIST }, AUDIT] : []),
    }),
    /** `PATCH /chart-of-accounts/rca-accounts/{id}` */
    updateRcaAccount: build.mutation<RcaAccount, { id: number; patch: Partial<RcaAccountInput> }>({
      query: ({ id, patch }) => ({ url: `${BASE}/rca-accounts/${id}`, method: "PATCH", body: patch }),
      transformResponse: (r: Envelope<RcaAccount>) => r.data,
      invalidatesTags: (r, _e, { id }) => (r ? [{ type: "RcaAccount", id: String(id) }, { type: "RcaAccount", id: LIST }, AUDIT] : []),
    }),
    /**
     * `DELETE /chart-of-accounts/rca-accounts/{id}` — 409 `rca_account_in_use` while any mapping or
     * child account cites it (deactivate it instead).
     */
    deleteRcaAccount: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/rca-accounts/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, e) => (e ? [] : ["RcaAccount", AUDIT]),
    }),
    /** `GET /chart-of-accounts/rca-account-imports` — import history, newest first. */
    getRcaImports: build.query<Paginated<RcaImport>, { page?: number } | void>({
      query: (q) => ({ url: `${BASE}/rca-account-imports`, params: clean({ page: q?.page, per_page: 10 }) }),
      providesTags: (r) => listTags("RcaImport", r?.data, (i) => i.id),
    }),
    /** `GET /chart-of-accounts/rca-account-imports/{id}` */
    getRcaImport: build.query<RcaImport, string>({
      query: (id) => `${BASE}/rca-account-imports/${id}`,
      transformResponse: (r: Envelope<RcaImport>) => r.data,
      providesTags: (_r, _e, id) => [{ type: "RcaImport", id }],
    }),
    /** `GET /chart-of-accounts/rca-account-imports/{id}/rows` — the review list. */
    getRcaImportRows: build.query<Paginated<RcaImportRow>, RcaImportRowQuery>({
      query: ({ id, page, perPage, action, review, nullStatus, search }) => ({
        url: `${BASE}/rca-account-imports/${id}/rows`,
        params: clean({ page, per_page: perPage, action, review: review || undefined, null_status: nullStatus || undefined, search: search?.trim() || undefined }),
      }),
      providesTags: (_r, _e, { id }) => [{ type: "RcaImport", id }],
    }),
    /** `POST /chart-of-accounts/rca-account-imports` (multipart `file`) — validates and previews; writes no account. */
    uploadRcaImport: build.mutation<RcaImport, File>({
      query: (file) => {
        const body = new FormData();
        body.append("file", file);
        return { url: `${BASE}/rca-account-imports`, method: "POST", body };
      },
      transformResponse: (r: Envelope<RcaImport>) => r.data,
      invalidatesTags: (r) => (r ? [{ type: "RcaImport", id: LIST }] : []),
    }),
    /** `POST /chart-of-accounts/rca-account-imports/{id}/commit` — writes it, all or nothing, once. */
    commitRcaImport: build.mutation<RcaImport, string>({
      query: (id) => ({ url: `${BASE}/rca-account-imports/${id}/commit`, method: "POST" }),
      transformResponse: (r: Envelope<RcaImport>) => r.data,
      invalidatesTags: (r, _e, id) => (r ? [{ type: "RcaImport", id }, { type: "RcaImport", id: LIST }, "RcaAccount", AUDIT] : []),
    }),
  }),
});

export const {
  useGetRcaTreeQuery,
  useGetRcaAccountsQuery,
  useGetRcaAccountQuery,
  useCreateRcaAccountMutation,
  useUpdateRcaAccountMutation,
  useDeleteRcaAccountMutation,
  useGetRcaImportsQuery,
  useGetRcaImportQuery,
  useGetRcaImportRowsQuery,
  useUploadRcaImportMutation,
  useCommitRcaImportMutation,
} = rcaApi;

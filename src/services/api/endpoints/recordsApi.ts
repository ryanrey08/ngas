import type { Row } from "@/features/modules/types";
import { api } from "../baseApi";
import { LEDGER_EFFECTS, POSTING_ACTIONS, recordListTag, recordSummaryTag, recordTag, relatedTags, type Tag } from "../apiTags";
import type { ResourceKey } from "../resources";
import { toQueryParams, type Envelope, type HistoryEntry, type ListParams, type Paginated } from "../apiTypes";

/**
 * Generic module records — every config-driven list tab ("<module>/<tab>", e.g.
 * "payables/disbursements") is one REST resource at `/<module>/<tab>`.
 */
export type RecordRow = Row & { id: string };

export interface RecordQuery extends ListParams {
  resource: ResourceKey;
}

export interface RecordDetail {
  data: RecordRow;
  history: HistoryEntry[];
}

const affected = (resource: ResourceKey, id?: string): Tag[] => [
  ...(id ? [recordTag(resource, id)] : []),
  recordListTag(resource),
  ...relatedTags(resource),
  ...(resource === "payables/disbursements" ? (["Notification"] as Tag[]) : []),
];

export const recordsApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** `GET /<resource>?page&per_page&search&sort&filter[…]&facets` */
    getRecords: build.query<Paginated<RecordRow>, RecordQuery>({
      query: ({ resource, ...params }) => ({ url: `/${resource}`, params: toQueryParams(params) }),
      providesTags: (r, _e, { resource }) => [...(r?.data ?? []).map((row) => recordTag(resource, row.id)), recordListTag(resource)],
    }),
    /** `GET /<resource>/summary` — the KPI tiles above a list (computed server-side over all rows). */
    getRecordSummary: build.query<Record<string, number | string>, ResourceKey>({
      query: (resource) => `/${resource}/summary`,
      transformResponse: (r: Envelope<Record<string, number | string>>) => r.data,
      providesTags: (_r, _e, resource) => [recordSummaryTag(resource)],
    }),
    /** `GET /<resource>/{id}` — one record plus its status history. */
    getRecord: build.query<RecordDetail, { resource: ResourceKey; id: string }>({
      query: ({ resource, id }) => `/${resource}/${id}`,
      providesTags: (_r, _e, { resource, id }) => [recordTag(resource, id)],
    }),
    /** `GET /<resource>/export` — every row matching the filters, for Export to Excel. Use the lazy hook. */
    exportRecords: build.query<RecordRow[], RecordQuery>({
      query: ({ resource, ...params }) => ({ url: `/${resource}/export`, params: toQueryParams({ ...params, page: undefined, perPage: undefined }) }),
      transformResponse: (r: Envelope<RecordRow[]>) => r.data,
      keepUnusedDataFor: 0,
    }),
    /** `POST /<resource>` */
    createRecord: build.mutation<RecordRow, { resource: ResourceKey; values: Record<string, string> }>({
      query: ({ resource, values }) => ({ url: `/${resource}`, method: "POST", body: values }),
      transformResponse: (r: Envelope<RecordRow>) => r.data,
      invalidatesTags: (r, _e, { resource }) => (r ? affected(resource) : []),
    }),
    /** `PATCH /<resource>/{id}` */
    updateRecord: build.mutation<RecordRow, { resource: ResourceKey; id: string; values: Record<string, string> }>({
      query: ({ resource, id, values }) => ({ url: `/${resource}/${id}`, method: "PATCH", body: values }),
      transformResponse: (r: Envelope<RecordRow>) => r.data,
      invalidatesTags: (r, _e, { resource, id }) => (r ? affected(resource, id) : []),
    }),
    /**
     * `POST /<resource>/{id}/{action}` — workflow transition (approve, reject, post, release…).
     * Not optimistic: financial status changes appear only after the server accepts them. Then the
     * list, its tiles and linked screens refetch; posting actions also refresh ledgers and reports.
     */
    transitionRecord: build.mutation<RecordRow, { resource: ResourceKey; id: string; action: string; to?: string; remarks?: string }>({
      query: ({ resource, id, action, remarks }) => ({ url: `/${resource}/${id}/${action}`, method: "POST", body: { remarks } }),
      transformResponse: (r: Envelope<RecordRow>) => r.data,
      invalidatesTags: (r, _e, { resource, id, action }) => (r ? [...affected(resource, id), ...(POSTING_ACTIONS.has(action) ? LEDGER_EFFECTS : [])] : []),
    }),
    /** `DELETE /<resource>/{id}` (drafts only). */
    deleteRecord: build.mutation<void, { resource: ResourceKey; id: string }>({
      query: ({ resource, id }) => ({ url: `/${resource}/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, e, { resource, id }) => (e ? [] : affected(resource, id)),
    }),
  }),
});

export const {
  useGetRecordsQuery,
  useGetRecordSummaryQuery,
  useGetRecordQuery,
  useLazyExportRecordsQuery,
  useCreateRecordMutation,
  useUpdateRecordMutation,
  useTransitionRecordMutation,
  useDeleteRecordMutation,
} = recordsApi;

/** @deprecated moved to journalApi; re-exported so existing imports keep working. */
export { useGenerateAutoJournalMutation } from "./journalApi";

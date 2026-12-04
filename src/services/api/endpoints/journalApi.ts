import type { JournalEntry, JournalEntryInput, JournalKind } from "@/features/journal/types";
import { api } from "../baseApi";
import { LIST, journalEntryEffects, recordListTag, type Tag } from "../apiTags";
import { toQueryParams, type Envelope, type ListParams, type Paginated } from "../apiTypes";

export interface JournalQuery extends ListParams {
  kind?: JournalKind;
  journalType?: string;
  department?: string;
}

const toParams = ({ kind, journalType, department, ...rest }: JournalQuery) =>
  toQueryParams({ ...rest, filters: { ...rest.filters, kind, journal_type: journalType, department } });

/** Mutation cache key shared by the entry form and the header Save/Post buttons (disables them while saving). */
export const SAVE_ENTRY_KEY = "journal-entry-save";

export const journalApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** `GET /journal-entries` — paginated, filtered by kind, dates, journal type, department, status, keyword. */
    getJournalEntries: build.query<Paginated<JournalEntry>, JournalQuery>({
      query: (q) => ({ url: "/journal-entries", params: toParams(q) }),
      providesTags: (r) => [...(r?.data ?? []).map((e) => ({ type: "JournalEntry" as const, id: e.id })), { type: "JournalEntry", id: LIST }],
    }),
    /** `GET /journal-entries/{id}` */
    getJournalEntry: build.query<JournalEntry, string>({
      query: (id) => `/journal-entries/${id}`,
      transformResponse: (r: Envelope<JournalEntry>) => r.data,
      providesTags: (_r, _e, id) => [{ type: "JournalEntry", id }],
    }),
    /** `POST /journal-entries` — saves a draft or posts directly (`status: "Posted"`). */
    createJournalEntry: build.mutation<JournalEntry, JournalEntryInput>({
      query: (body) => ({ url: "/journal-entries", method: "POST", body }),
      transformResponse: (r: Envelope<JournalEntry>) => r.data,
      invalidatesTags: (r, _e, arg) => (r ? journalEntryEffects(arg.journalType) : []),
    }),
    /** `POST /journal-entries/{id}/post` — posts a draft. */
    postJournalEntry: build.mutation<JournalEntry, JournalEntry>({
      query: (e) => ({ url: `/journal-entries/${e.id}/post`, method: "POST" }),
      transformResponse: (r: Envelope<JournalEntry>) => r.data,
      invalidatesTags: (r, _e, e) => (r ? [{ type: "JournalEntry", id: e.id }, ...journalEntryEffects(e.journalType)] : []),
    }),
    /**
     * `POST /journal-entries/{id}/reverse` — the server flags the entry "Reversed" and books a contra
     * entry. Not optimistic: the UI shows the new status only after the server confirms the posting.
     */
    reverseJournalEntry: build.mutation<JournalEntry, JournalEntry>({
      query: (e) => ({ url: `/journal-entries/${e.id}/reverse`, method: "POST" }),
      transformResponse: (r: Envelope<JournalEntry>) => r.data,
      invalidatesTags: (r, _e, e): Tag[] => (r ? [{ type: "JournalEntry", id: e.id }, ...journalEntryEffects(e.journalType)] : []),
    }),
    /** `GET /journal-entries/export` — every entry matching the filters (no paging), for Export to Excel. Use the lazy hook. */
    exportJournalEntries: build.query<JournalEntry[], JournalQuery>({
      query: (q) => ({ url: "/journal-entries/export", params: toParams({ ...q, page: undefined, perPage: undefined }) }),
      transformResponse: (r: Envelope<JournalEntry[]>) => r.data,
      keepUnusedDataFor: 0,
    }),
    /** `POST /double-entry/auto-journal/generate` — drafts journal entries from the active rules. */
    generateAutoJournal: build.mutation<{ generated: number; entries: Array<{ id: string; transactionNo: string }> }, void>({
      query: () => ({ url: "/double-entry/auto-journal/generate", method: "POST" }),
      transformResponse: (r: Envelope<{ generated: number; entries: Array<{ id: string; transactionNo: string }> }>) => r.data,
      invalidatesTags: (r) => (r ? [...journalEntryEffects("General Journal (GJ)"), recordListTag("double-entry/auto-journal")] : []),
    }),
  }),
});

export const {
  useGetJournalEntriesQuery,
  useGetJournalEntryQuery,
  useCreateJournalEntryMutation,
  usePostJournalEntryMutation,
  useReverseJournalEntryMutation,
  useLazyExportJournalEntriesQuery,
  useGenerateAutoJournalMutation,
} = journalApi;

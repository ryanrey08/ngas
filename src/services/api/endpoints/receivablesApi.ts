import type { ReceivablesOverview } from "@/features/receivables/types";
import { api } from "../baseApi";
import type { Envelope } from "../apiTypes";

/** Accounts Receivable. List tabs (receivables, collections, adjustments, aging) use recordsApi. */
export const receivablesApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** `GET /receivables/overview` — collections KPIs, trend, by-customer split and collections list. */
    getReceivablesOverview: build.query<ReceivablesOverview, void>({
      query: () => "/receivables/overview",
      transformResponse: (r: Envelope<ReceivablesOverview>) => r.data,
      providesTags: [{ type: "Overview", id: "receivables" }],
    }),
  }),
});

export const { useGetReceivablesOverviewQuery } = receivablesApi;

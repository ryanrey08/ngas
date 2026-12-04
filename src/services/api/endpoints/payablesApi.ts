import type { PayablesOverview } from "@/features/payables/types";
import { api } from "../baseApi";
import type { Envelope } from "../apiTypes";

/** Accounts Payable. List tabs (suppliers, invoices, disbursements, withholding tax, aging) use recordsApi. */
export const payablesApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** `GET /payables/overview` — AP aging buckets, by-supplier aging, trend and recent transactions. */
    getPayablesOverview: build.query<PayablesOverview, void>({
      query: () => "/payables/overview",
      transformResponse: (r: Envelope<PayablesOverview>) => r.data,
      providesTags: [{ type: "Overview", id: "payables" }],
    }),
  }),
});

export const { useGetPayablesOverviewQuery } = payablesApi;

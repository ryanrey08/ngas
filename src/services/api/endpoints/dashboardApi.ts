import type { HomeSummary } from "@/features/home/types";
import { api } from "../baseApi";
import type { Envelope } from "../apiTypes";

export const dashboardApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** `GET /dashboard/summary` — home KPIs and recent activity. Refreshed by any financial mutation. */
    getDashboardSummary: build.query<HomeSummary, void>({
      query: () => "/dashboard/summary",
      transformResponse: (r: Envelope<HomeSummary>) => r.data,
      providesTags: ["Dashboard"],
    }),
  }),
});

export const { useGetDashboardSummaryQuery } = dashboardApi;

/**
 * Every REST resource behind a config-driven list tab, grouped by eNGAS module.
 * A resource "<module>/<tab>" is served at `/<module>/<tab>` with the generic records contract
 * (list, summary, detail, export, create, update, transition, delete) in endpoints/recordsApi.ts.
 * Module-specific endpoints (overviews, journal entries, COA tree, report generation) live in
 * their own endpoints/<module>Api.ts file.
 */
export const MODULE_RESOURCES = {
  doubleEntry: ["double-entry/auto-journal", "double-entry/templates"],
  accrual: ["accrual/adjusting", "accrual/accrued-expenses", "accrual/accrued-revenues", "accrual/amortization", "accrual/deferral", "accrual/inquiry"],
  coa: ["coa/groups", "coa/classes", "coa/types", "coa/mapping", "coa/history"],
  journals: ["journals/crj", "journals/cdj", "journals/ckdj", "journals/gj", "journals/gl", "journals/sl"],
  cash: ["cash/transactions", "cash/receipts", "cash/disbursements", "cash/bank-reconciliation", "cash/petty-cash", "cash/cash-position", "cash/direct-tracking"],
  receivables: ["receivables/receivables", "receivables/collections", "receivables/adjustments", "receivables/aging", "receivables/reports"],
  payables: ["payables/suppliers", "payables/invoices", "payables/disbursements", "payables/withholding-tax", "payables/aging", "payables/reports"],
  financialReports: ["financial-reports/categories", "financial-reports/templates", "financial-reports/scheduled"],
  setup: ["setup/funds", "setup/departments"],
} as const;

export type ModuleKey = keyof typeof MODULE_RESOURCES;

/** A known resource, e.g. "payables/disbursements". */
export type KnownResource = (typeof MODULE_RESOURCES)[ModuleKey][number];

/**
 * Resource key accepted by the records endpoints. Known resources autocomplete; any other string is
 * still allowed because list tabs are driven by config (src/features/modules/listConfigs.ts).
 */
export type ResourceKey = KnownResource | (string & {});

export type CashResource = (typeof MODULE_RESOURCES)["cash"][number];
export type ReceivablesResource = (typeof MODULE_RESOURCES)["receivables"][number];
export type PayablesResource = (typeof MODULE_RESOURCES)["payables"][number];
export type JournalBookResource = (typeof MODULE_RESOURCES)["journals"][number];

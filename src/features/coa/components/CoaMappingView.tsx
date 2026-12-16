"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { GitCompareArrows, Save, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { DatePicker, FormInput, FormSelect, FormTextarea } from "@/components/forms";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { SectionCard } from "@/components/ui/SectionCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { userCan } from "@/features/auth/authUtils";
import { selectCurrentUser } from "@/features/auth/authSelectors";
import { usePageCommand } from "@/hooks/usePageCommand";
import { downloadCsv, formatDate } from "@/lib/utils";
import { errorMessage } from "@/services/api/errors";
import { useCreateCoaMappingMutation, useDeleteCoaMappingMutation, useGetCoaMappingsQuery, useGetLedgerAccountsQuery, useUpdateCoaMappingMutation } from "@/services/api/endpoints/coaRefApi";
import { useGetRcaAccountsQuery } from "@/services/api/endpoints/rcaApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import type { CoaMapping } from "../coaRefTypes";
import { DeleteDialog, REF_PAGE_SIZE, RefFilterCard, RowButtons, useSaveErrorHandler } from "./CoaRefShared";

const PERIOD_OPTIONS = [{ value: "current", label: "In force today" }];
const EMPTY = { search: "", period: "" };

/** "Current" (in force today), "Scheduled" (starts later) or "Closed" (ended). */
function periodStatus(m: CoaMapping): string {
  if (m.is_current) return "Current";
  const today = new Date().toISOString().slice(0, 10);
  return m.effective_from > today ? "Scheduled" : "Closed";
}

const fmt = (d: string | null) => (d ? formatDate(`${d}T00:00:00`) : "Open-ended");

/** COA Mapping tab: legacy (agency) accounts → RCA accounts over time, `/chart-of-accounts/coa-mappings`. */
export function CoaMappingView() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const canManage = userCan(user, "coa_mappings.manage");
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ open: boolean; editing: CoaMapping | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<{ id: number; label: string } | null>(null);
  const [remove, removeState] = useDeleteCoaMappingMutation();

  const list = useGetCoaMappingsQuery({ page, perPage: REF_PAGE_SIZE, search: applied.search, current: applied.period === "current" || undefined });
  const rows = list.data?.data ?? [];

  usePageCommand("new", () =>
    canManage ? setForm({ open: true, editing: null }) : dispatch(showToast({ variant: "error", title: "Not allowed", description: "You need the coa_mappings.manage permission." })),
  );
  usePageCommand("export", () => {
    downloadCsv(
      "engas-coa-mapping.csv",
      rows.map((m) => ({
        "Legacy Code": m.account?.code ?? "",
        "Legacy Account Title": m.account?.name ?? "",
        "RCA Code": m.rca_account?.code ?? "",
        "RCA Account Title": m.rca_account?.name ?? "",
        "Effective From": m.effective_from,
        "Effective To": m.effective_to ?? "",
        Status: periodStatus(m),
      })),
    );
    dispatch(showToast({ variant: "success", title: "COA mapping exported", description: `${rows.length} rows (this page)` }));
  });

  const columns: Column<CoaMapping>[] = [
    { key: "legacy", header: "Legacy Code", cell: (m) => <span className="font-mono">{m.account?.code ?? "—"}</span> },
    { key: "legacyTitle", header: "Legacy Account Title", cell: (m) => m.account?.name ?? "—" },
    { key: "rca", header: "RCA Code", cell: (m) => <span className="font-mono">{m.rca_account?.code ?? "—"}</span> },
    { key: "rcaTitle", header: "RCA Account Title", cell: (m) => <span className="font-semibold">{m.rca_account?.name ?? "—"}</span> },
    { key: "from", header: "Effective From", hideOnMobile: true, cell: (m) => fmt(m.effective_from) },
    { key: "to", header: "Effective To", hideOnMobile: true, cell: (m) => fmt(m.effective_to) },
    { key: "status", header: "Status", align: "center", cell: (m) => <StatusBadge status={periodStatus(m)} /> },
  ];

  return (
    <>
      <RefFilterCard
        columns="lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto]"
        onSubmit={() => {
          setApplied(draft);
          setPage(1);
        }}
        onReset={() => {
          setDraft(EMPTY);
          setApplied(EMPTY);
          setPage(1);
        }}
      >
        <FormInput label="Legacy / RCA Code or Title" placeholder="e.g. 1-01-01-010 or Petty Cash" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <FormSelect label="Period" placeholder="All periods" options={PERIOD_OPTIONS} value={draft.period} onChange={(e) => setDraft({ ...draft, period: e.target.value })} />
      </RefFilterCard>

      <SectionCard
        title="COA Mapping"
        icon={GitCompareArrows}
        bodyClassName="p-0"
        actions={
          <span className="text-xs text-neutral-600">
            Total Records: <b className="text-ink-900">{(list.data?.meta.total ?? 0).toLocaleString()}</b>
          </span>
        }
      >
        {list.error && !list.data ? (
          <ErrorState message={errorMessage(list.error)} onRetry={list.refetch} />
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            getRowId={(m) => String(m.id)}
            caption="COA mappings"
            loading={list.isLoading}
            fetching={list.isFetching}
            pageSize={REF_PAGE_SIZE}
            page={page}
            onPageChange={setPage}
            server={{ total: list.data?.meta.total ?? 0, sort: null, onSortChange: () => undefined }}
            emptyState={<EmptyState icon={GitCompareArrows} title="No mappings match your filters" />}
            rowActions={
              canManage
                ? (m) => (
                    <RowButtons
                      label={`${m.account?.code ?? ""} → ${m.rca_account?.code ?? ""}`}
                      onEdit={() => setForm({ open: true, editing: m })}
                      onDelete={() => setDeleting({ id: m.id, label: `${m.account?.code ?? "?"} → ${m.rca_account?.code ?? "?"} (from ${m.effective_from})` })}
                    />
                  )
                : undefined
            }
          />
        )}
      </SectionCard>

      <MappingFormModal open={form.open} editing={form.editing} onClose={() => setForm({ open: false, editing: null })} />
      <DeleteDialog target={deleting} noun="Mapping" onClose={() => setDeleting(null)} loading={removeState.isLoading} run={(id) => remove(id)} />
    </>
  );
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const schema = z
  .object({
    account_id: z.string().min(1, "Select the legacy account"),
    rca_account_id: z.string().min(1, "Select the RCA account"),
    effective_from: z.string().regex(DATE, "Effective date is required"),
    effective_to: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Invalid date"),
    description: z.string().trim().max(2000, "Max 2000 characters"),
  })
  .refine((v) => !v.effective_to || v.effective_to >= v.effective_from, { path: ["effective_to"], message: "Must be on or after the effective date" });
type Values = z.infer<typeof schema>;
const FIELDS = ["account_id", "rca_account_id", "effective_from", "effective_to", "description"] as const;
const DEFAULTS: Values = { account_id: "", rca_account_id: "", effective_from: "", effective_to: "", description: "" };

function MappingFormModal({ open, editing, onClose }: { open: boolean; editing: CoaMapping | null; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [create, createState] = useCreateCoaMappingMutation();
  const [update, updateState] = useUpdateCoaMappingMutation();
  const saving = createState.isLoading || updateState.isLoading;
  const [accountSearch, setAccountSearch] = useState("");
  const [rcaSearch, setRcaSearch] = useState("");
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULTS });
  const onFail = useSaveErrorHandler(setError, FIELDS, "description", editing ? "Could not update mapping" : "Could not create mapping");

  useEffect(() => {
    if (!open) return;
    setAccountSearch("");
    setRcaSearch("");
    reset(
      editing
        ? {
            account_id: editing.account ? String(editing.account.id) : "",
            rca_account_id: editing.rca_account ? String(editing.rca_account.id) : "",
            effective_from: editing.effective_from,
            effective_to: editing.effective_to ?? "",
            description: editing.description ?? "",
          }
        : DEFAULTS,
    );
  }, [open, editing, reset]);

  // Pickers: up to 100 matches each, searched on the server. Only accounts in use can be mapped.
  const accounts = useGetLedgerAccountsQuery({ perPage: 100, search: accountSearch, isActive: true }, { skip: !open });
  const rca = useGetRcaAccountsQuery({ perPage: 100, search: rcaSearch, status: undefined, sort: "code" }, { skip: !open });
  const accountOptions = withCurrent(
    (accounts.data?.data ?? []).map((a) => ({ value: String(a.id), label: `${a.code} – ${a.name}` })),
    editing?.account ? { value: String(editing.account.id), label: `${editing.account.code} – ${editing.account.name}` } : null,
  );
  const rcaOptions = withCurrent(
    (rca.data?.data ?? []).filter((a) => a.is_active && !a.is_heading).map((a) => ({ value: String(a.id), label: `${a.code} – ${a.name}${a.account_type ? ` (${a.account_type.name})` : ""}` })),
    editing?.rca_account ? { value: String(editing.rca_account.id), label: `${editing.rca_account.code} – ${editing.rca_account.name}` } : null,
  );

  const onValid = async (v: Values) => {
    if (saving) return;
    const input = {
      account_id: Number(v.account_id),
      rca_account_id: Number(v.rca_account_id),
      effective_from: v.effective_from,
      effective_to: v.effective_to || null,
      description: v.description || null,
    };
    const res = editing ? await update({ id: editing.id, patch: input }) : await create(input);
    if ("data" in res && res.data) {
      dispatch(showToast({ variant: "success", title: editing ? "Mapping updated" : "Mapping created", description: `${res.data.account?.code ?? ""} → ${res.data.rca_account?.code ?? ""}` }));
      onClose();
    } else onFail(res.error);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      title={editing ? "Edit COA Mapping" : "New COA Mapping"}
      description="Both accounts must be of the same account type. One legacy account cannot be mapped twice over the same dates."
      footer={
        <>
          <Button variant="outline" leftIcon={<X />} onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="coa-mapping-form" variant="blue" leftIcon={<Save />} loading={saving}>
            {editing ? "Save Changes" : "Create Mapping"}
          </Button>
        </>
      }
    >
      <form id="coa-mapping-form" noValidate onSubmit={handleSubmit(onValid)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormInput label="Find legacy account" placeholder="Code or title" value={accountSearch} onChange={(e) => setAccountSearch(e.target.value)} />
        <FormSelect label="Legacy Account" required placeholder={accounts.isFetching ? "Loading…" : "Select…"} options={accountOptions} error={errors.account_id?.message} {...register("account_id")} />
        <FormInput label="Find RCA account" placeholder="Code, UACS or title" value={rcaSearch} onChange={(e) => setRcaSearch(e.target.value)} />
        <FormSelect label="RCA Account" required placeholder={rca.isFetching ? "Loading…" : "Select…"} options={rcaOptions} error={errors.rca_account_id?.message} {...register("rca_account_id")} />
        <DatePicker label="Effective From" required error={errors.effective_from?.message} {...register("effective_from")} />
        <DatePicker label="Effective To" hint="Leave blank while still in force" error={errors.effective_to?.message} {...register("effective_to")} />
        <FormTextarea label="Remarks" containerClassName="sm:col-span-2" rows={2} error={errors.description?.message} {...register("description")} />
      </form>
    </Modal>
  );
}

/** Keeps the saved choice selectable while the search shows other results. */
function withCurrent(options: { value: string; label: string }[], current: { value: string; label: string } | null) {
  return current && !options.some((o) => o.value === current.value) ? [current, ...options] : options;
}

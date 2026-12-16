"use client";

import { History } from "lucide-react";
import { useState } from "react";
import { DatePicker, FormInput, FormSelect } from "@/components/forms";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { SectionCard } from "@/components/ui/SectionCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { usePageCommand } from "@/hooks/usePageCommand";
import { downloadCsv } from "@/lib/utils";
import { errorMessage } from "@/services/api/errors";
import { useGetCoaAuditLogsQuery } from "@/services/api/endpoints/coaRefApi";
import { useAppDispatch } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import { COA_AUDIT_ACTION_LABELS, COA_AUDIT_SUBJECT_LABELS, type CoaAuditAction, type CoaAuditLog, type CoaAuditSubject } from "../coaRefTypes";
import { REF_PAGE_SIZE, RefFilterCard } from "./CoaRefShared";

const EMPTY = { search: "", recordType: "", action: "", from: "", to: "" };
const SUBJECT_OPTIONS = Object.entries(COA_AUDIT_SUBJECT_LABELS).map(([value, label]) => ({ value, label }));
const ACTION_OPTIONS = Object.entries(COA_AUDIT_ACTION_LABELS).map(([value, label]) => ({ value, label }));
const ACTION_TONE = { created: "green", updated: "blue", deleted: "red" } as const;

const changedFields = (l: CoaAuditLog) => (Array.isArray(l.changes) ? [] : Object.keys(l.changes));
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });

/** History / Audit Trail tab: `GET /chart-of-accounts/audit-logs` (read-only; entries come from the backend's domain events). */
export function CoaHistoryView() {
  const dispatch = useAppDispatch();
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<CoaAuditLog | null>(null);
  const datesBad = Boolean(draft.from && draft.to && draft.to < draft.from);

  const list = useGetCoaAuditLogsQuery({
    page,
    perPage: REF_PAGE_SIZE,
    search: applied.search,
    recordType: (applied.recordType || undefined) as CoaAuditSubject | undefined,
    action: (applied.action || undefined) as CoaAuditAction | undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
  });
  const rows = list.data?.data ?? [];

  usePageCommand("export", () => {
    downloadCsv(
      "engas-coa-audit-trail.csv",
      rows.map((l) => ({
        "Date / Time": l.created_at,
        Record: l.record.type_label,
        Code: l.record.code ?? "",
        Name: l.record.name ?? "",
        Action: l.action_label,
        "Fields Changed": changedFields(l).join(", "),
        User: l.user?.name ?? "System",
        Remarks: l.remarks ?? "",
      })),
    );
    dispatch(showToast({ variant: "success", title: "Audit trail exported", description: `${rows.length} rows (this page)` }));
  });

  const columns: Column<CoaAuditLog>[] = [
    { key: "date", header: "Date / Time", cell: (l) => <span className="whitespace-nowrap">{when(l.created_at)}</span> },
    { key: "record", header: "Record", cell: (l) => l.record.type_label },
    { key: "code", header: "Code", cell: (l) => <span className="font-mono">{l.record.code ?? "—"}</span> },
    { key: "name", header: "Name", cell: (l) => <span className="font-semibold">{l.record.name ?? "—"}</span> },
    { key: "action", header: "Action", align: "center", cell: (l) => <StatusBadge status={l.action_label} tone={ACTION_TONE[l.action]} /> },
    {
      key: "fields",
      header: "Fields Changed",
      hideOnMobile: true,
      cell: (l) => {
        const f = changedFields(l);
        return <span className="line-clamp-2 text-neutral-600">{f.length ? f.join(", ") : "—"}</span>;
      },
    },
    { key: "user", header: "User", cell: (l) => l.user?.name ?? "System" },
    { key: "remarks", header: "Remarks", hideOnMobile: true, cell: (l) => <span className="line-clamp-2 text-neutral-600">{l.remarks ?? "—"}</span> },
  ];

  return (
    <>
      <RefFilterCard
        columns="lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_auto]"
        onSubmit={() => {
          if (datesBad) return;
          setApplied(draft);
          setPage(1);
        }}
        onReset={() => {
          setDraft(EMPTY);
          setApplied(EMPTY);
          setPage(1);
        }}
      >
        <FormInput label="Code / Name / Remarks" placeholder="e.g. 1-01-01-010" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <FormSelect label="Record" placeholder="All records" options={SUBJECT_OPTIONS} value={draft.recordType} onChange={(e) => setDraft({ ...draft, recordType: e.target.value })} />
        <FormSelect label="Action" placeholder="All actions" options={ACTION_OPTIONS} value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} />
        <DatePicker label="From" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        <DatePicker label="To" value={draft.to} error={datesBad ? "Must be on or after From" : undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
      </RefFilterCard>

      <SectionCard
        title="Audit Trail"
        icon={History}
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
            getRowId={(l) => String(l.id)}
            caption="Chart of accounts audit trail"
            loading={list.isLoading}
            fetching={list.isFetching}
            pageSize={REF_PAGE_SIZE}
            page={page}
            onPageChange={setPage}
            server={{ total: list.data?.meta.total ?? 0, sort: null, onSortChange: () => undefined }}
            onRowClick={setOpen}
            selectedId={open ? String(open.id) : null}
            emptyState={<EmptyState icon={History} title="No changes match your filters" />}
          />
        )}
      </SectionCard>

      <Modal open={open !== null} onClose={() => setOpen(null)} size="lg" title={open ? `${open.record.type_label} ${open.action_label.toLowerCase()}` : ""} description={open ? `${open.record.code ?? ""} ${open.record.name ?? ""} · ${when(open.created_at)} · ${open.user?.name ?? "System"}` : undefined}>
        {open && <AuditDetail log={open} />}
      </Modal>
    </>
  );
}

function AuditDetail({ log }: { log: CoaAuditLog }) {
  const fields = changedFields(log);
  const values = log.action === "deleted" ? log.old_values : log.new_values;
  return (
    <div className="space-y-3 text-xs">
      {log.action === "updated" && !Array.isArray(log.changes) ? (
        <table className="w-full border-collapse">
          <caption className="sr-only">Changed fields</caption>
          <thead>
            <tr className="bg-neutral-100 text-left">
              <th scope="col" className="px-2 py-1.5 font-semibold">Field</th>
              <th scope="col" className="px-2 py-1.5 font-semibold">Before</th>
              <th scope="col" className="px-2 py-1.5 font-semibold">After</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const c = (log.changes as Record<string, { old: unknown; new: unknown }>)[f];
              return (
                <tr key={f} className="border-b border-neutral-100">
                  <td className="px-2 py-1.5 font-mono">{f}</td>
                  <td className="px-2 py-1.5 text-neutral-600">{show(c.old)}</td>
                  <td className="px-2 py-1.5 text-ink-900">{show(c.new)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <dl className="grid grid-cols-[minmax(0,140px)_1fr] gap-y-1">
          {Object.entries(values ?? {}).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-neutral-600">{k}</dt>
              <dd className="text-ink-900">{show(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {log.remarks && (
        <p>
          <b>Remarks:</b> {log.remarks}
        </p>
      )}
      {log.record.exists === false && <p className="text-neutral-500">This record no longer exists.</p>}
    </div>
  );
}

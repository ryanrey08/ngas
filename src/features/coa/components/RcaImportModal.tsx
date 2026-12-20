"use client";

import { CheckCircle2, FileSpreadsheet, History, Upload } from "lucide-react";
import { useState } from "react";
import { Pagination } from "@/components/tables/Pagination";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/utils";
import { errorMessage, fieldErrors } from "@/services/api/errors";
import { useCommitRcaImportMutation, useGetRcaImportQuery, useGetRcaImportRowsQuery, useGetRcaImportsQuery, useUploadRcaImportMutation } from "@/services/api/endpoints/rcaApi";
import { useAppDispatch } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import type { RcaImport, RcaImportAction, RcaImportRowQuery } from "../rcaTypes";

const ROWS_PER_PAGE = 25;

/** Same limits the backend enforces on the import (`.xlsx`, up to 5 MB); checked here first so a wrong file never leaves the browser. */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Returns why the chosen file can't be imported, or null when it may be uploaded. */
function importFileProblem(file: File): string | null {
  if (!/\.xlsx$/i.test(file.name)) return "Choose an Excel workbook (.xlsx).";
  // Some systems report no type for .xlsx; an explicit different type is refused.
  if (file.type && file.type !== XLSX_MIME) return "Choose an Excel workbook (.xlsx).";
  if (file.size === 0) return "The selected file is empty.";
  if (file.size > MAX_IMPORT_BYTES) return "The workbook is larger than 5 MB.";
  return null;
}

type View = "review" | "all" | "insert" | "update" | "null";
const VIEWS: Array<{ key: View; label: string; query: Partial<RcaImportRowQuery> }> = [
  { key: "review", label: "Needs review", query: { review: true } },
  { key: "insert", label: "New", query: { action: "insert" } },
  { key: "update", label: "Updates", query: { action: "update" } },
  { key: "null", label: "Blank status", query: { nullStatus: true } },
  { key: "all", label: "All rows", query: {} },
];

const ACTION_TONE: Record<RcaImportAction, "green" | "blue" | "gray" | "red" | "amber"> = {
  insert: "green",
  update: "blue",
  unchanged: "gray",
  conflict: "red",
  duplicate: "amber",
  invalid: "red",
};

/**
 * Import COA's object code list (.xlsx) in two steps: upload validates and previews (nothing is
 * written), then Commit writes the accepted rows in one transaction. Rows that conflict, repeat
 * or are invalid are never written and stay listed for review.
 */
export function RcaImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [file, setFile] = useState<File | null>(null);
  const [importId, setImportId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [upload, uploadState] = useUploadRcaImportMutation();
  const [commit, commitState] = useCommitRcaImportMutation();
  const history = useGetRcaImportsQuery(undefined, { skip: !open });
  const current = useGetRcaImportQuery(importId ?? "", { skip: !importId });

  const busy = uploadState.isLoading || commitState.isLoading;
  const imp = current.data;

  const close = () => {
    if (busy) return;
    setFile(null);
    setImportId(null);
    setUploadError(null);
    onClose();
  };

  const onUpload = async () => {
    if (!file || busy) return;
    const problem = importFileProblem(file);
    if (problem) {
      setUploadError(problem);
      return;
    }
    setUploadError(null);
    const res = await upload(file);
    if ("data" in res && res.data) {
      setImportId(res.data.id);
      return;
    }
    setUploadError(fieldErrors(res.error).file ?? errorMessage(res.error));
  };

  const onCommit = async () => {
    if (!imp || busy) return;
    const res = await commit(imp.id);
    if ("data" in res && res.data) {
      const s = res.data.summary;
      dispatch(showToast({ variant: "success", title: "Import committed", description: `${s.insert} added, ${s.update} updated, ${s.needs_review} left for review` }));
      return;
    }
    dispatch(showToast({ variant: "error", title: "Could not commit the import", description: errorMessage(res.error) }));
  };

  return (
    <Modal
      open={open}
      onClose={close}
      dismissible={!busy}
      size="xl"
      icon={<FileSpreadsheet className="h-5 w-5" aria-hidden />}
      title="Import Object Codes (Excel)"
      description="Columns: Classification, Sub-Class, Group, Object Code, UACS, Status. Accounts are matched by UACS code, never by title."
      footer={
        imp ? (
          <>
            <Button variant="outline" onClick={() => setImportId(null)} disabled={busy}>
              Import another file
            </Button>
            {imp.status === "validated" ? (
              <Button variant="success" leftIcon={<CheckCircle2 />} loading={commitState.isLoading} disabled={imp.summary.insert + imp.summary.update === 0} onClick={onCommit}>
                Commit {imp.summary.insert + imp.summary.update} account{imp.summary.insert + imp.summary.update === 1 ? "" : "s"}
              </Button>
            ) : (
              <Button variant="blue" onClick={close}>
                Done
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="outline" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant="blue" leftIcon={<Upload />} loading={uploadState.isLoading} disabled={!file} onClick={onUpload}>
              Upload &amp; Validate
            </Button>
          </>
        )
      }
    >
      {!importId ? (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-neutral-300 p-6 text-center hover:border-blue-400">
            <FileSpreadsheet className="h-8 w-8 text-green-700" aria-hidden />
            <span className="text-sm font-semibold text-ink-900">{file ? file.name : "Choose the object code workbook (.xlsx)"}</span>
            <span className="text-xs text-neutral-500">{file ? `${(file.size / 1024).toFixed(1)} KB` : "Nothing is written until you review the preview and commit."}</span>
            <input
              type="file"
              accept={`.xlsx,${XLSX_MIME}`}
              className="sr-only"
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null;
                const problem = chosen ? importFileProblem(chosen) : null;
                setFile(problem ? null : chosen);
                setUploadError(problem);
                // Lets the same file be picked again after fixing it.
                e.target.value = "";
              }}
            />
          </label>
          {uploadError && <Alert>{uploadError}</Alert>}
          <ImportHistory imports={history.data?.data ?? []} loading={history.isLoading} onOpen={setImportId} />
        </div>
      ) : current.error ? (
        <ErrorState message={errorMessage(current.error)} onRetry={current.refetch} />
      ) : !imp ? (
        <LoadingSpinner label="Loading import…" />
      ) : (
        <ImportPreview imp={imp} />
      )}
    </Modal>
  );
}

function ImportPreview({ imp }: { imp: RcaImport }) {
  const [view, setView] = useState<View>(imp.summary.needs_review > 0 ? "review" : "all");
  const [page, setPage] = useState(1);
  const query = VIEWS.find((v) => v.key === view)?.query ?? {};
  const rows = useGetRcaImportRowsQuery({ id: imp.id, page, perPage: ROWS_PER_PAGE, ...query });
  const s = imp.summary;
  const tiles: Array<[string, number, string]> = [
    ["Rows read", s.total_rows, "text-ink-900"],
    [imp.status === "completed" ? "Added" : "New", s.insert, "text-green-700"],
    [imp.status === "completed" ? "Updated" : "Updates", s.update, "text-blue-700"],
    ["Unchanged", s.unchanged, "text-neutral-700"],
    ["Needs review", s.needs_review, s.needs_review ? "text-red-700" : "text-neutral-700"],
    ["Blank status (kept NULL)", s.null_status, "text-neutral-700"],
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
        <span className="font-semibold text-ink-900">{imp.source_name}</span>
        {imp.sheet_name && <span>· sheet “{imp.sheet_name}”</span>}
        <StatusBadge status={imp.status === "completed" ? "Posted" : "Pending"} className="ml-auto" />
        <span>{imp.status === "completed" ? `Committed ${imp.committed_at ? new Date(imp.committed_at).toLocaleString() : ""}` : "Preview: nothing written yet"}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map(([label, value, tone]) => (
          <div key={label} className="rounded-lg border border-neutral-200 bg-white p-2">
            <p className="text-[11px] text-neutral-500">{label}</p>
            <p className={cn("text-lg font-bold", tone)}>{value.toLocaleString()}</p>
          </div>
        ))}
      </div>
      {s.needs_review > 0 && (
        <Alert tone="warning">
          {s.needs_review} row{s.needs_review === 1 ? "" : "s"} will not be written ({s.conflict} conflict, {s.duplicate} duplicate, {s.invalid} invalid). Fix them in the workbook or in the chart, then import again.
        </Alert>
      )}
      <div role="tablist" aria-label="Rows" className="flex flex-wrap gap-1">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            role="tab"
            type="button"
            aria-selected={view === v.key}
            onClick={() => {
              setView(v.key);
              setPage(1);
            }}
            className={cn("rounded-md px-2.5 py-1 text-xs font-semibold", view === v.key ? "bg-navy-900 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200")}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="scrollbar-thin max-h-[45vh] overflow-auto rounded-lg border border-neutral-200">
        {rows.error ? (
          <ErrorState message={errorMessage(rows.error)} onRetry={rows.refetch} />
        ) : !rows.data ? (
          <div className="p-6 text-center">
            <LoadingSpinner label="Loading rows…" />
          </div>
        ) : rows.data.data.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-500">No rows in this view.</p>
        ) : (
          <table className="w-full min-w-[760px] text-xs">
            <thead className="sticky top-0 bg-neutral-100 text-left">
              <tr>
                <th className="px-2 py-1.5">Row</th>
                <th className="px-2 py-1.5">UACS</th>
                <th className="px-2 py-1.5">Title</th>
                <th className="px-2 py-1.5">Level</th>
                <th className="px-2 py-1.5">Status</th>
                <th className="px-2 py-1.5">Action</th>
                <th className="px-2 py-1.5">Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.data.data.map((r) => (
                <tr key={r.id} className="border-t border-neutral-100 align-top">
                  <td className="px-2 py-1.5 text-neutral-500">{r.row_number}</td>
                  <td className="px-2 py-1.5 font-mono">{r.uacs_code ?? r.raw.UACS ?? "—"}</td>
                  <td className="px-2 py-1.5">{r.title ?? "—"}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{r.level_label ?? "—"}</td>
                  <td className="px-2 py-1.5">{r.raw.Status?.trim() ? r.raw.Status : <span className="text-neutral-400">NULL</span>}</td>
                  <td className="px-2 py-1.5">
                    <StatusBadge status={r.action_label} tone={ACTION_TONE[r.action]} />
                  </td>
                  <td className="px-2 py-1.5">
                    <ul className="space-y-0.5">
                      {r.issues
                        .filter((i) => i.severity !== "info" || i.code !== "null_status")
                        .map((i, n) => (
                          <li key={n} className={cn(i.severity === "error" ? "text-red-700" : i.severity === "warning" ? "text-amber-700" : "text-neutral-500")}>
                            {i.message}
                          </li>
                        ))}
                      {r.changes &&
                        Object.entries(r.changes).map(([f, c]) => (
                          <li key={f} className="text-blue-700">
                            {f}: {String(c.from ?? "∅")} → {String(c.to ?? "∅")}
                          </li>
                        ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.data && rows.data.meta.total > ROWS_PER_PAGE && <Pagination page={page} pageSize={ROWS_PER_PAGE} total={rows.data.meta.total} onPageChange={setPage} />}
    </div>
  );
}

function ImportHistory({ imports, loading, onOpen }: { imports: RcaImport[]; loading: boolean; onOpen: (id: string) => void }) {
  return (
    <section aria-label="Recent imports">
      <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
        <History className="h-3.5 w-3.5" aria-hidden /> Recent imports
      </h3>
      {loading ? (
        <LoadingSpinner label="Loading history…" />
      ) : imports.length === 0 ? (
        <p className="text-xs text-neutral-500">No imports yet.</p>
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 text-xs">
          {imports.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => onOpen(i.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-left hover:bg-brand-50/40">
                <span className="font-semibold text-ink-900">{i.source_name}</span>
                <span className="text-neutral-500">{new Date(i.created_at).toLocaleString()}</span>
                <span className="text-neutral-500">{i.uploaded_by?.name}</span>
                <span className="ml-auto">
                  {i.summary.total_rows} rows · {i.summary.insert} new · {i.summary.update} updated · {i.summary.needs_review} to review
                </span>
                <StatusBadge status={i.status === "completed" ? "Posted" : "Pending"} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

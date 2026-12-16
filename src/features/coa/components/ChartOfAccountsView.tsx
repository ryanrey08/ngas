"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CircleAlert, Copy, FileSpreadsheet, FileText, Filter, ListTree, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { FormInput, FormSelect } from "@/components/forms";
import { Pagination } from "@/components/tables/Pagination";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { SectionCard } from "@/components/ui/SectionCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { userCan } from "@/features/auth/authUtils";
import { selectCurrentUser } from "@/features/auth/authSelectors";
import { usePageCommand } from "@/hooks/usePageCommand";
import { cn, downloadCsv } from "@/lib/utils";
import { errorMessage } from "@/services/api/errors";
import { useDeleteRcaAccountMutation, useGetRcaAccountQuery, useGetRcaAccountsQuery, useGetRcaTreeQuery } from "@/services/api/endpoints/rcaApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import { RCA_LEVEL_LABELS, rcaStatusLabel, type RcaAccount, type RcaLevel, type RcaSortField, type RcaStatus, type RcaTreeNode } from "../rcaTypes";
import { RcaAccountFormModal } from "./RcaAccountFormModal";
import { RcaImportModal } from "./RcaImportModal";
import { DeleteDialog } from "./CoaRefShared";

const PER_PAGE = 50;
const EMPTY = { keyword: "", accountTypeId: "", level: "", status: "" };
type Filters = typeof EMPTY;

const LEVEL_OPTIONS = ([1, 2, 3, 4] as const).map((l) => ({ value: String(l), label: RCA_LEVEL_LABELS[l] }));
const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "none", label: "No status (blank in source)" },
];

/** COA's status: Active/Inactive badge, or a muted dash where the source gave none (kept NULL). */
function RcaStatusCell({ status }: { status: RcaStatus }) {
  if (status === null) return <span className="text-neutral-400" title="No status in the source list">—</span>;
  return <StatusBadge status={rcaStatusLabel(status)} />;
}

export function ChartOfAccountsView() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const canManage = userCan(user, "rca_accounts.manage");
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ field: RcaSortField; order: "asc" | "desc" }>({ field: "sort_order", order: "asc" });
  const [expanded, setExpanded] = useState<Set<number> | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<{ open: boolean; editing: RcaAccount | null }>({ open: false, editing: null });
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState<{ id: number; label: string } | null>(null);
  const [removeAccount, removeState] = useDeleteRcaAccountMutation();

  const filtering = Boolean(applied.keyword.trim() || applied.accountTypeId || applied.level || applied.status);
  const tree = useGetRcaTreeQuery();
  const list = useGetRcaAccountsQuery(
    {
      page,
      perPage: PER_PAGE,
      search: applied.keyword,
      accountTypeId: applied.accountTypeId ? Number(applied.accountTypeId) : undefined,
      level: applied.level ? (Number(applied.level) as RcaLevel) : undefined,
      status: (applied.status || undefined) as "active" | "inactive" | "none" | undefined,
      sort: sort.field,
      order: sort.order,
    },
    { skip: !filtering },
  );

  const nodes = useMemo(() => tree.data ?? [], [tree.data]);
  // Classifications are the level-1 headings: they name each account type.
  const classifications = useMemo(() => nodes.filter((n) => n.level === 1), [nodes]);
  const typeName = useMemo(() => new Map(classifications.map((n) => [n.account_type_id, n.name])), [classifications]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const children = useMemo(() => {
    const map = new Map<number | null, RcaTreeNode[]>();
    for (const n of nodes) {
      const key = n.parent_id !== null && byId.has(n.parent_id) ? n.parent_id : null;
      map.set(key, [...(map.get(key) ?? []), n]);
    }
    return map;
  }, [nodes, byId]);

  // Classifications open by default; everything else collapsed.
  const open = useMemo(() => expanded ?? new Set(classifications.map((n) => n.id)), [expanded, classifications]);

  const visibleTree = useMemo(() => {
    const out: Array<{ node: RcaTreeNode; depth: number }> = [];
    const walk = (parent: number | null, depth: number) => {
      for (const n of children.get(parent) ?? []) {
        out.push({ node: n, depth });
        if (open.has(n.id)) walk(n.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [children, open]);

  const toggle = (id: number) =>
    setExpanded(() => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Opens every heading above an account so it shows in the tree, and selects it. */
  const reveal = (id: number) => {
    const next = new Set(open);
    let cursor = byId.get(id)?.parent_id ?? null;
    while (cursor !== null) {
      next.add(cursor);
      cursor = byId.get(cursor)?.parent_id ?? null;
    }
    setExpanded(next);
    setSelectedId(id);
  };

  usePageCommand("new", () => setForm({ open: true, editing: null }));
  usePageCommand("export", () => {
    const rows = filtering
      ? (list.data?.data ?? []).map((a) => ({ code: a.code, uacs: a.uacs_code, name: a.name, level: a.level, type: a.account_type?.name, status: a.status }))
      : nodes.map((n) => ({ code: n.code, uacs: n.uacs_code, name: n.name, level: n.level, type: typeName.get(n.account_type_id), status: n.status }));
    downloadCsv(
      "engas-revised-chart-of-accounts.csv",
      rows.map((r) => ({ "Account Code": r.code, UACS: r.uacs ?? "", "Account Title": r.name, Level: r.level ? RCA_LEVEL_LABELS[r.level] : "", Classification: r.type ?? "", Status: rcaStatusLabel(r.status) })),
    );
    dispatch(showToast({ variant: "success", title: "Chart of Accounts exported", description: `${rows.length} accounts` }));
  });

  const active = filtering ? list : tree;
  const loading = active.isLoading || (filtering && list.isFetching && !list.data);
  const total = filtering ? (list.data?.meta.total ?? 0) : nodes.length;

  const sortBy = (field: RcaSortField) => {
    setSort((s) => ({ field, order: s.field === field && s.order === "asc" ? "desc" : "asc" }));
    setPage(1);
  };

  const sortHeader = (field: RcaSortField, label: string) => (
    <th scope="col" className="px-3 py-2.5 text-left font-semibold" aria-sort={filtering && sort.field === field ? (sort.order === "asc" ? "ascending" : "descending") : undefined}>
      {filtering ? (
        <button type="button" onClick={() => sortBy(field)} className="inline-flex items-center gap-1 hover:underline">
          {label}
          {sort.field === field && (sort.order === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
        </button>
      ) : (
        label
      )}
    </th>
  );

  return (
    <>
      <SectionCard title="Search / Filter" icon={Filter} bodyClassName="p-3">
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(draft);
            setPage(1);
          }}
        >
          <FormInput label="Account Code / UACS / Title" placeholder="e.g. 10101010 or Petty Cash" value={draft.keyword} onChange={(e) => setDraft({ ...draft, keyword: e.target.value })} />
          <FormSelect
            label="Account Classification"
            placeholder="All Classifications"
            options={classifications.map((c) => ({ value: String(c.account_type_id), label: c.name }))}
            value={draft.accountTypeId}
            onChange={(e) => setDraft({ ...draft, accountTypeId: e.target.value })}
          />
          <FormSelect label="Account Level" placeholder="All Levels" options={LEVEL_OPTIONS} value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value })} />
          <FormSelect label="Status" placeholder="All" options={STATUS_OPTIONS} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} />
          <div className="flex items-end gap-2">
            <Button type="submit" variant="blue" leftIcon={<Search />}>
              Search
            </Button>
            <Button
              variant="outline"
              leftIcon={<RotateCcw />}
              onClick={() => {
                setDraft(EMPTY);
                setApplied(EMPTY);
                setPage(1);
              }}
            >
              Reset
            </Button>
          </div>
        </form>
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <SectionCard
          title={filtering ? "Search Results" : "Chart of Accounts (RCA)"}
          icon={ListTree}
          bodyClassName="p-0"
          actions={
            <span className="flex items-center gap-3">
              <span className="text-xs text-neutral-600">
                Total Records: <b className="text-ink-900">{total.toLocaleString()}</b>
              </span>
              {canManage && (
                <Button size="xs" variant="excel" leftIcon={<FileSpreadsheet />} onClick={() => setImportOpen(true)}>
                  Import Excel
                </Button>
              )}
            </span>
          }
        >
          {active.error && !active.data ? (
            <ErrorState message={errorMessage(active.error)} onRetry={active.refetch} />
          ) : loading || !active.data ? (
            <div className="py-16 text-center">
              <LoadingSpinner size="lg" label="Loading accounts…" />
            </div>
          ) : !filtering && nodes.length === 0 ? (
            <EmptyState
              icon={ListTree}
              title="The Revised Chart of Accounts is empty"
              description={canManage ? "Import COA's object code list (Excel) to load it." : "No RCA accounts have been loaded yet."}
              action={
                canManage ? (
                  <Button variant="excel" leftIcon={<FileSpreadsheet />} onClick={() => setImportOpen(true)}>
                    Import Excel
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="scrollbar-thin relative max-h-[70vh] overflow-auto">
                <table className="w-full min-w-[860px] text-xs">
                  <caption className="sr-only">Revised Chart of Accounts</caption>
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-navy-900 text-white">
                      {sortHeader("code", "Account Code")}
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">UACS</th>
                      {sortHeader("name", "Account Title")}
                      {filtering && <th scope="col" className="px-3 py-2.5 text-left font-semibold">Description</th>}
                      {sortHeader("level", "Level")}
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">Classification</th>
                      {filtering && <th scope="col" className="px-3 py-2.5 text-left font-semibold">Parent Account</th>}
                      <th scope="col" className="px-3 py-2.5 text-center font-semibold">Status</th>
                      <th scope="col" className="px-3 py-2.5 text-center font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtering ? (
                      (list.data?.data ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 text-center text-sm text-neutral-500">
                            No accounts match your filters.
                          </td>
                        </tr>
                      ) : (
                        (list.data?.data ?? []).map((a) => (
                          <tr key={a.id} onClick={() => setSelectedId(a.id)} className={cn("cursor-pointer border-b border-neutral-100 hover:bg-brand-50/40", selectedId === a.id && "bg-blue-50", a.is_heading && "font-semibold")}>
                            <td className="px-3 py-1.5 font-mono whitespace-nowrap">{a.code}</td>
                            <td className="px-3 py-1.5 font-mono text-neutral-600">{a.uacs_code ?? "—"}</td>
                            <td className="px-3 py-1.5">{a.name}</td>
                            <td className="max-w-xs px-3 py-1.5 text-neutral-600">
                              <span className="line-clamp-2" title={a.description ?? undefined}>
                                {a.description ?? "—"}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{a.level_label ?? "—"}</td>
                            <td className="px-3 py-1.5">{a.account_type?.name ?? "—"}</td>
                            <td className="px-3 py-1.5">{a.parent ? `${a.parent.code} – ${a.parent.name}` : "—"}</td>
                            <td className="px-3 py-1.5 text-center">
                              <RcaStatusCell status={a.status} />
                            </td>
                            <RowActions code={a.code} name={a.name} canManage={canManage} onEdit={() => setForm({ open: true, editing: a })} />
                          </tr>
                        ))
                      )
                    ) : (
                      visibleTree.map(({ node: n, depth }) => {
                        const hasKids = (children.get(n.id)?.length ?? 0) > 0;
                        const isOpen = open.has(n.id);
                        return (
                          <tr key={n.id} onClick={() => setSelectedId(n.id)} className={cn("cursor-pointer border-b border-neutral-100 hover:bg-brand-50/40", selectedId === n.id && "bg-blue-50", n.is_heading && "font-semibold")}>
                            <td className="px-3 py-1.5 whitespace-nowrap" style={{ paddingLeft: 12 + depth * 16 }}>
                              <span className="inline-flex items-center gap-1">
                                {hasKids ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggle(n.id);
                                    }}
                                    aria-label={`${isOpen ? "Collapse" : "Expand"} ${n.name}`}
                                    aria-expanded={isOpen}
                                    className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200"
                                  >
                                    {isOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
                                  </button>
                                ) : (
                                  <span className="w-[18px]" aria-hidden />
                                )}
                                <span className="font-mono">{n.code}</span>
                              </span>
                            </td>
                            <td className="px-3 py-1.5 font-mono font-normal text-neutral-600">{n.uacs_code ?? "—"}</td>
                            <td className="px-3 py-1.5">{n.name}</td>
                            <td className="px-3 py-1.5 font-normal whitespace-nowrap">{n.level ? RCA_LEVEL_LABELS[n.level] : "—"}</td>
                            <td className="px-3 py-1.5 font-normal">{typeName.get(n.account_type_id) ?? "—"}</td>
                            <td className="px-3 py-1.5 text-center font-normal">
                              <RcaStatusCell status={n.status} />
                            </td>
                            <RowActions code={n.code} name={n.name} canManage={false} />
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {filtering && list.data && list.data.meta.total > PER_PAGE && <Pagination page={page} pageSize={PER_PAGE} total={list.data.meta.total} onPageChange={setPage} />}
            </>
          )}
        </SectionCard>

        <AccountDetails
          id={selectedId}
          typeName={typeName}
          canManage={canManage}
          onSelect={(id) => (filtering ? setSelectedId(id) : reveal(id))}
          onEdit={(a) => setForm({ open: true, editing: a })}
          onDelete={(a) => setDeleting({ id: a.id, label: `${a.code} – ${a.name}` })}
        />
      </div>

      <RcaAccountFormModal open={form.open} editing={form.editing} nodes={nodes} onClose={() => setForm({ open: false, editing: null })} />
      <RcaImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <DeleteDialog
        target={deleting}
        noun="RCA account"
        onClose={() => setDeleting(null)}
        loading={removeState.isLoading}
        run={async (id) => {
          const res = await removeAccount(id);
          if (!res.error && selectedId === id) setSelectedId(null);
          return res;
        }}
      />
    </>
  );
}

function RowActions({ code, name, canManage, onEdit }: { code: string; name: string; canManage: boolean; onEdit?: () => void }) {
  const dispatch = useAppDispatch();
  return (
    <td className="px-3 py-1.5 text-center font-normal" onClick={(e) => e.stopPropagation()}>
      <span className="inline-flex gap-1">
        {canManage && onEdit && (
          <button type="button" aria-label={`Edit ${code}`} title="Edit" className="rounded p-1 text-neutral-600 hover:bg-neutral-100" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-label={`Copy ${code}`}
          className="rounded p-1 text-neutral-600 hover:bg-neutral-100"
          onClick={() => {
            void navigator.clipboard?.writeText(`${code} ${name}`);
            dispatch(showToast({ variant: "success", title: "Copied", description: `${code} – ${name}` }));
          }}
        >
          <Copy className="h-3.5 w-3.5" aria-hidden />
        </button>
      </span>
    </td>
  );
}

/** Account details (GET /rca-accounts/{id}): breadcrumb to the top heading, and its sub-accounts. */
function AccountDetails({
  id,
  typeName,
  canManage,
  onSelect,
  onEdit,
  onDelete,
}: {
  id: number | null;
  typeName: Map<number, string>;
  canManage: boolean;
  onSelect: (id: number) => void;
  onEdit: (a: RcaAccount) => void;
  onDelete: (a: RcaAccount) => void;
}) {
  const detail = useGetRcaAccountQuery(id ?? 0, { skip: id === null });
  const kids = useGetRcaAccountsQuery({ parentId: id ?? 0, perPage: 100, sort: "sort_order" }, { skip: id === null || !detail.data?.children_count });
  const a = detail.data && detail.data.id === id ? detail.data : null;

  return (
    <div className="space-y-4">
      <SectionCard
        title="Account Details"
        icon={CircleAlert}
        actions={
          a && canManage ? (
            <span className="flex gap-1.5">
              <Button size="xs" variant="outline" leftIcon={<Pencil />} onClick={() => onEdit(a)}>
                Edit
              </Button>
              <Button
                size="xs"
                variant="outlineDanger"
                leftIcon={<Trash2 />}
                onClick={() => onDelete(a)}
                disabled={(a.children_count ?? 0) > 0 || (a.mappings_count ?? 0) > 0}
                title={(a.children_count ?? 0) > 0 || (a.mappings_count ?? 0) > 0 ? "In use (has sub-accounts or COA mappings): deactivate it instead" : "Delete"}
              >
                Delete
              </Button>
            </span>
          ) : undefined
        }
      >
        {id === null ? (
          <p className="text-xs text-neutral-500">Select an account to view its details.</p>
        ) : detail.error ? (
          <ErrorState message={errorMessage(detail.error)} onRetry={detail.refetch} />
        ) : !a ? (
          <LoadingSpinner label="Loading account…" />
        ) : (
          <>
            {a.ancestors && a.ancestors.length > 0 && (
              <nav aria-label="Account hierarchy" className="mb-3 flex flex-wrap items-center gap-1 text-[11px] text-neutral-600">
                {a.ancestors.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1">
                    <button type="button" className="rounded px-1 text-blue-700 hover:underline" onClick={() => onSelect(p.id)} title={p.name}>
                      {p.code}
                    </button>
                    <ChevronRight className="h-3 w-3" aria-hidden />
                  </span>
                ))}
                <span className="font-semibold text-ink-900">{a.code}</span>
              </nav>
            )}
            <dl className="grid grid-cols-[minmax(0,110px)_1fr] gap-y-1.5 text-xs">
              {(
                [
                  ["Account Code", a.code],
                  ["UACS Code", a.uacs_code ?? "—"],
                  ["Account Title", a.name],
                  ["Classification", a.account_type?.name ?? typeName.get(a.account_type?.id ?? 0) ?? "—"],
                  ["Sub-Class", a.level === 2 ? a.name : (a.sub_class ?? "—")],
                  ["Group", a.level === 3 ? a.name : (a.group_name ?? "—")],
                  ["Parent Account", a.parent ? `${a.parent.code} – ${a.parent.name}` : "—"],
                  ["Account Level", a.level_label ?? "—"],
                  ["Normal Balance", a.account_type ? (a.account_type.normal_balance === "debit" ? "Debit" : "Credit") : "—"],
                  ["Posting", a.is_heading ? "No (heading)" : "Yes"],
                  ["Sub-accounts", String(a.children_count ?? 0)],
                  ["COA Mappings", String(a.mappings_count ?? 0)],
                  ["In use in eNGAS", a.is_active ? "Yes" : "No"],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="font-semibold text-neutral-600">{k}</dt>
                  <dd className="text-ink-900">: {v}</dd>
                </div>
              ))}
              <dt className="font-semibold text-neutral-600">Status</dt>
              <dd>
                : <RcaStatusCell status={a.status} />
              </dd>
            </dl>
          </>
        )}
      </SectionCard>
      {a && (a.children_count ?? 0) > 0 && (
        <SectionCard title={`Sub-accounts (${a.children_count})`} icon={ListTree} bodyClassName="p-0">
          {kids.isLoading ? (
            <div className="p-3">
              <LoadingSpinner label="Loading sub-accounts…" />
            </div>
          ) : (
            <ul className="scrollbar-thin max-h-72 divide-y divide-neutral-100 overflow-auto text-xs">
              {(kids.data?.data ?? []).map((k) => (
                <li key={k.id}>
                  <button type="button" onClick={() => onSelect(k.id)} className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-brand-50/40">
                    <span>
                      <span className="font-mono text-neutral-600">{k.code}</span> {k.name}
                    </span>
                    <RcaStatusCell status={k.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}
      <SectionCard title="Description" icon={FileText}>
        <p className="text-xs text-neutral-700">{a?.description ?? "—"}</p>
      </SectionCard>
    </div>
  );
}

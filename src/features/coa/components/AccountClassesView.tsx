"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList, FileText, Landmark, Layers, Settings2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormInput, FormSelect, FormTextarea } from "@/components/forms";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { SectionCard } from "@/components/ui/SectionCard";
import { userCan } from "@/features/auth/authUtils";
import { selectCurrentUser } from "@/features/auth/authSelectors";
import { usePageCommand } from "@/hooks/usePageCommand";
import { downloadCsv } from "@/lib/utils";
import { errorMessage } from "@/services/api/errors";
import {
  useCreateAccountClassificationMutation,
  useDeleteAccountClassificationMutation,
  useGetAccountClassificationsQuery,
  useGetAccountGroupsQuery,
  useGetAccountTypesQuery,
  useUpdateAccountClassificationMutation,
} from "@/services/api/endpoints/coaRefApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import type { AccountClassification, AccountTypeRef } from "../coaRefTypes";
import {
  ACTIVE_OPTIONS,
  ActiveBadge,
  DeleteDialog,
  FormFooter,
  FormSection,
  REF_PAGE_SIZE,
  RefChildList,
  RefDetails,
  RefFilterCard,
  RefSplit,
  RowButtons,
  SwitchField,
  SystemTag,
  balanceLabel,
  financialStatement,
  optBool,
  optNumber,
  useSaveErrorHandler,
} from "./CoaRefShared";

const EMPTY = { search: "", accountTypeId: "", active: "" };

/** Account Classes tab: the backend's account classifications (`/chart-of-accounts/account-classifications`). */
export function AccountClassesView() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const canManage = userCan(user, "account_classifications.manage");
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ open: boolean; editing: AccountClassification | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<{ id: number; label: string } | null>(null);
  const [remove, removeState] = useDeleteAccountClassificationMutation();

  const types = useGetAccountTypesQuery({ perPage: 100 });
  const typeOptions = (types.data?.data ?? []).map((t) => ({ value: String(t.id), label: `${t.code} – ${t.name}` }));
  const list = useGetAccountClassificationsQuery({ page, perPage: REF_PAGE_SIZE, search: applied.search, accountTypeId: optNumber(applied.accountTypeId), isActive: optBool(applied.active) });
  const rows = list.data?.data ?? [];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = rows.find((c) => c.id === selectedId) ?? null;
  const groups = useGetAccountGroupsQuery({ perPage: 10, accountClassificationId: selected?.id ?? 0 }, { skip: !selected });

  usePageCommand("new", () =>
    canManage ? setForm({ open: true, editing: null }) : dispatch(showToast({ variant: "error", title: "Not allowed", description: "You need the account_classifications.manage permission." })),
  );
  usePageCommand("export", () => {
    downloadCsv(
      "engas-account-classes.csv",
      rows.map((c) => ({ "Class Code": c.code, "Class Name": c.name, "Account Type": c.account_type?.name ?? "", "Financial Statement": financialStatement(c.account_type?.code), "Normal Balance": balanceLabel(c.account_type?.normal_balance), Description: c.description ?? "", Status: c.is_active ? "Active" : "Inactive" })),
    );
    dispatch(showToast({ variant: "success", title: "Account classes exported", description: `${rows.length} rows (this page)` }));
  });

  const columns: Column<AccountClassification>[] = [
    { key: "code", header: "Class Code", cell: (c) => <span className="font-mono">{c.code}</span> },
    {
      key: "name",
      header: "Class Name",
      cell: (c) => (
        <span className="font-semibold">
          {c.name}
          {c.is_system && <SystemTag />}
        </span>
      ),
    },
    { key: "type", header: "Account Type", cell: (c) => c.account_type?.name ?? "—" },
    { key: "statement", header: "Financial Statement", hideOnMobile: true, cell: (c) => financialStatement(c.account_type?.code) },
    { key: "description", header: "Description", hideOnMobile: true, cell: (c) => <span className="line-clamp-2 text-neutral-600">{c.description ?? "—"}</span> },
    { key: "status", header: "Status", align: "center", cell: (c) => <ActiveBadge active={c.is_active} /> },
  ];

  return (
    <>
      <RefFilterCard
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
        <FormInput label="Account Class Code / Name" placeholder="Search class code or name…" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <FormSelect label="Account Type" placeholder="All Types" options={typeOptions} value={draft.accountTypeId} onChange={(e) => setDraft({ ...draft, accountTypeId: e.target.value })} />
        <FormSelect label="Status" placeholder="All" options={ACTIVE_OPTIONS} value={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.value })} />
      </RefFilterCard>

      <RefSplit>
        <SectionCard
          title="Account Classes"
          icon={Landmark}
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
              getRowId={(c) => String(c.id)}
              caption="Account classes"
              loading={list.isLoading}
              fetching={list.isFetching}
              pageSize={REF_PAGE_SIZE}
              page={page}
              onPageChange={setPage}
              server={{ total: list.data?.meta.total ?? 0, sort: null, onSortChange: () => undefined }}
              onRowClick={(c) => setSelectedId(c.id)}
              selectedId={selected ? String(selected.id) : null}
              emptyState={<EmptyState icon={Landmark} title="No account classes match your filters" />}
              rowActions={
                canManage
                  ? (c) => (
                      <RowButtons
                        label={c.name}
                        onEdit={() => setForm({ open: true, editing: c })}
                        onDelete={() => setDeleting({ id: c.id, label: `${c.code} – ${c.name}` })}
                        deleteBlocked={c.is_system ? "System classes cannot be deleted" : undefined}
                      />
                    )
                  : undefined
              }
            />
          )}
        </SectionCard>

        <div className="space-y-4">
          <RefDetails
            title="Account Class Details"
            noun="class"
            rows={
              selected
                ? [
                    ["Class Code", <span key="c" className="font-mono">{selected.code}</span>],
                    ["Class Name", selected.name],
                    ["Account Type", selected.account_type ? `${selected.account_type.code} – ${selected.account_type.name}` : "—"],
                    ["Financial Statement", financialStatement(selected.account_type?.code)],
                    ["Normal Balance", balanceLabel(selected.account_type?.normal_balance)],
                    ["Description", selected.description ?? "—"],
                    ["Status", <ActiveBadge key="s" active={selected.is_active} />],
                  ]
                : null
            }
          />
          {selected && (
            <RefChildList
              title="Account Groups under this Class"
              icon={Layers}
              total={groups.data?.meta.total}
              loading={groups.isLoading}
              columns={["Group Code", "Group Name"]}
              rows={groups.data?.data ?? []}
              empty="No account groups under this class yet."
            />
          )}
        </div>
      </RefSplit>

      <ClassFormModal open={form.open} editing={form.editing} types={types.data?.data ?? []} onClose={() => setForm({ open: false, editing: null })} />
      <DeleteDialog target={deleting} noun="Account class" onClose={() => setDeleting(null)} loading={removeState.isLoading} run={(id) => remove(id)} />
    </>
  );
}

const schema = z.object({
  account_type_id: z.string().min(1, "Select an account type"),
  code: z.string().trim().min(1, "Class code is required").max(30, "Max 30 characters"),
  name: z.string().trim().min(1, "Class name is required").max(150, "Max 150 characters"),
  description: z.string().trim().max(2000, "Max 2000 characters"),
  sort_order: z.string().regex(/^\d*$/, "Whole number"),
  is_active: z.boolean(),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["account_type_id", "code", "name", "description", "sort_order", "is_active"] as const;
const DEFAULTS: Values = { account_type_id: "", code: "", name: "", description: "", sort_order: "", is_active: true };

function ClassFormModal({ open, editing, types, onClose }: { open: boolean; editing: AccountClassification | null; types: AccountTypeRef[]; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [create, createState] = useCreateAccountClassificationMutation();
  const [update, updateState] = useUpdateAccountClassificationMutation();
  const saving = createState.isLoading || updateState.isLoading;
  const { register, handleSubmit, reset, setError, watch, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULTS });
  const onFail = useSaveErrorHandler(setError, FIELDS, "name", editing ? "Could not update account class" : "Could not create account class");
  const addAnother = useRef(false);
  const typeOptions = types.map((t) => ({ value: String(t.id), label: `${t.code} – ${t.name}` }));
  const type = types.find((t) => String(t.id) === watch("account_type_id"));

  useEffect(() => {
    if (open)
      reset(
        editing
          ? { account_type_id: editing.account_type ? String(editing.account_type.id) : "", code: editing.code, name: editing.name, description: editing.description ?? "", sort_order: String(editing.sort_order), is_active: editing.is_active }
          : DEFAULTS,
      );
  }, [open, editing, reset]);

  const onValid = async (v: Values) => {
    if (saving) return;
    const input = {
      account_type_id: Number(v.account_type_id),
      code: v.code,
      name: v.name,
      description: v.description || null,
      // A system class cannot be deactivated; don't send a flag it would refuse.
      ...(!editing?.is_system && { is_active: v.is_active }),
      ...(v.sort_order !== "" && { sort_order: Number(v.sort_order) }),
    };
    const res = editing ? await update({ id: editing.id, patch: input }) : await create(input);
    if ("data" in res && res.data) {
      dispatch(showToast({ variant: "success", title: editing ? "Account class updated" : "Account class created", description: `${res.data.code} – ${res.data.name}` }));
      if (!editing && addAnother.current) reset({ ...DEFAULTS, account_type_id: v.account_type_id });
      else onClose();
    } else onFail(res.error);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="xl"
      icon={<Landmark />}
      title={editing ? `Edit Account Class – ${editing.name}` : "New Account Class"}
      footer={<FormFooter formId="account-class-form" saving={saving} editing={Boolean(editing)} onCancel={onClose} onIntent={(more) => (addAnother.current = more)} />}
    >
      <form id="account-class-form" noValidate onSubmit={handleSubmit(onValid)} className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <FormSection title="Account Class Information" icon={ClipboardList}>
          <div className="grid gap-3">
            <FormInput label="Class Code" required placeholder="e.g. 1-01" error={errors.code?.message} {...register("code")} />
            <FormInput label="Class Name" required placeholder="e.g. Cash and Cash Equivalents" error={errors.name?.message} {...register("name")} />
            <FormSelect label="Account Type" required placeholder="Select…" options={typeOptions} error={errors.account_type_id?.message} {...register("account_type_id")} />
            <dl className="grid grid-cols-[minmax(0,120px)_1fr] gap-y-1.5 text-xs">
              <dt className="font-semibold text-neutral-600">Financial Statement</dt>
              <dd className="text-ink-900">: {type ? financialStatement(type.code) : "—"}</dd>
              <dt className="font-semibold text-neutral-600">Normal Balance</dt>
              <dd className="text-ink-900">: {type ? balanceLabel(type.normal_balance) : "—"}</dd>
            </dl>
            <FormInput label="Display Order" inputMode="numeric" placeholder="0" error={errors.sort_order?.message} {...register("sort_order")} />
          </div>
        </FormSection>
        <FormSection title="Class Settings" icon={Settings2}>
          <div className="grid gap-3">
            <SwitchField label="Active" hint={editing?.is_system ? "System classes stay active" : undefined} disabled={editing?.is_system} {...register("is_active")} />
            <SwitchField label="System Class (Read-Only)" hint="Set by the system seed; cannot be changed here" checked={Boolean(editing?.is_system)} disabled readOnly />
          </div>
        </FormSection>
        <FormSection title="Description" icon={FileText} className="md:col-span-2">
          <FormTextarea label="Description" rows={3} placeholder="What this class covers" error={errors.description?.message} {...register("description")} />
        </FormSection>
      </form>
    </Modal>
  );
}

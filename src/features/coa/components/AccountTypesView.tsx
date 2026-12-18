"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList, FileText, Layers, Settings2, Shapes } from "lucide-react";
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
import { useCreateAccountTypeMutation, useDeleteAccountTypeMutation, useGetAccountTypesQuery, useUpdateAccountTypeMutation } from "@/services/api/endpoints/coaRefApi";
import { useGetRcaAccountsQuery } from "@/services/api/endpoints/rcaApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import type { AccountType, NormalBalance } from "../coaRefTypes";
import {
  DeleteDialog,
  FormFooter,
  FormSection,
  NORMAL_BALANCE_OPTIONS,
  REF_PAGE_SIZE,
  RefChildList,
  RefDetails,
  RefFilterCard,
  RefSplit,
  RowButtons,
  accountNature,
  balanceLabel,
  financialStatement,
  useSaveErrorHandler,
} from "./CoaRefShared";

const EMPTY = { search: "", balance: "" };

/** Account Types tab: `GET/POST/PATCH/DELETE /chart-of-accounts/account-types`. */
export function AccountTypesView() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const canManage = userCan(user, "account_types.manage");
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ open: boolean; editing: AccountType | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<{ id: number; label: string } | null>(null);
  const [remove, removeState] = useDeleteAccountTypeMutation();

  const list = useGetAccountTypesQuery({ page, perPage: REF_PAGE_SIZE, search: applied.search, normalBalance: (applied.balance || undefined) as NormalBalance | undefined });
  const rows = list.data?.data ?? [];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = rows.find((t) => t.id === selectedId) ?? null;
  const accounts = useGetRcaAccountsQuery({ perPage: 5, accountTypeId: selected?.id ?? 0, sort: "code" }, { skip: !selected });

  usePageCommand("new", () =>
    canManage ? setForm({ open: true, editing: null }) : dispatch(showToast({ variant: "error", title: "Not allowed", description: "You need the account_types.manage permission." })),
  );
  usePageCommand("export", () => {
    downloadCsv(
      "engas-account-types.csv",
      rows.map((t) => ({ "Type Code": t.code, "Type Name": t.name, Nature: accountNature(t.code), "Normal Balance": balanceLabel(t.normal_balance), "Financial Statement": financialStatement(t.code), Description: t.description ?? "", "Sort Order": t.sort_order })),
    );
    dispatch(showToast({ variant: "success", title: "Account types exported", description: `${rows.length} rows (this page)` }));
  });

  const columns: Column<AccountType>[] = [
    { key: "code", header: "Type Code", cell: (t) => <span className="font-mono">{t.code}</span> },
    { key: "name", header: "Type Name", cell: (t) => <span className="font-semibold">{t.name}</span> },
    { key: "nature", header: "Nature", hideOnMobile: true, cell: (t) => accountNature(t.code) },
    { key: "normal_balance", header: "Normal Balance", cell: (t) => t.normal_balance_label || balanceLabel(t.normal_balance) },
    { key: "description", header: "Description", cell: (t) => <span className="line-clamp-2 text-neutral-600">{t.description ?? "—"}</span> },
    { key: "statement", header: "Financial Statement", hideOnMobile: true, cell: (t) => financialStatement(t.code) },
  ];

  return (
    <>
      <RefFilterCard
        columns="lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto]"
        onSubmit={() => {
          setApplied({ ...draft, search: draft.search.trim() });
          setPage(1);
        }}
        onReset={() => {
          setDraft(EMPTY);
          setApplied(EMPTY);
          setPage(1);
        }}
      >
        <FormInput label="Account Type Code / Name" placeholder="Search type code or name…" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <FormSelect label="Normal Balance" placeholder="All" options={NORMAL_BALANCE_OPTIONS} value={draft.balance} onChange={(e) => setDraft({ ...draft, balance: e.target.value })} />
      </RefFilterCard>

      <RefSplit>
        <SectionCard
          title="Account Types"
          icon={Shapes}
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
              getRowId={(t) => String(t.id)}
              caption="Account types"
              loading={list.isLoading}
              fetching={list.isFetching}
              pageSize={REF_PAGE_SIZE}
              page={page}
              onPageChange={setPage}
              server={{ total: list.data?.meta.total ?? 0, sort: null, onSortChange: () => undefined }}
              onRowClick={(t) => setSelectedId(t.id)}
              selectedId={selected ? String(selected.id) : null}
              emptyState={<EmptyState icon={Shapes} title={applied.search || applied.balance ? "No account types match your filters" : "No account types yet"} />}
              rowActions={
                canManage
                  ? (t) => <RowButtons label={t.name} onEdit={() => setForm({ open: true, editing: t })} onDelete={() => setDeleting({ id: t.id, label: `${t.code} – ${t.name}` })} />
                  : undefined
              }
            />
          )}
        </SectionCard>

        <div className="space-y-4">
          <RefDetails
            title="Account Type Details"
            noun="type"
            rows={
              selected
                ? [
                    ["Type Code", <span key="c" className="font-mono">{selected.code}</span>],
                    ["Type Name", selected.name],
                    ["Nature", accountNature(selected.code)],
                    ["Normal Balance", selected.normal_balance_label || balanceLabel(selected.normal_balance)],
                    ["Financial Statement", financialStatement(selected.code)],
                    ["Description", selected.description ?? "—"],
                  ]
                : null
            }
          />
          {selected && (
            <RefChildList
              title="Accounts under this Type"
              icon={Layers}
              total={accounts.data?.meta.total}
              loading={accounts.isLoading}
              columns={["Account Code", "Account Title"]}
              rows={accounts.data?.data ?? []}
              empty="No Revised COA accounts under this type yet."
              viewAllHref="/coa/accounts"
            />
          )}
        </div>
      </RefSplit>

      <AccountTypeFormModal open={form.open} editing={form.editing} onClose={() => setForm({ open: false, editing: null })} />
      <DeleteDialog target={deleting} noun="Account type" onClose={() => setDeleting(null)} loading={removeState.isLoading} run={(id) => remove(id)} />
    </>
  );
}

const schema = z.object({
  code: z.string().trim().min(1, "Type code is required").max(20, "Max 20 characters"),
  name: z.string().trim().min(1, "Type name is required").max(100, "Max 100 characters"),
  normal_balance: z.enum(["debit", "credit"], { message: "Select the normal balance" }),
  description: z.string().trim().max(2000, "Max 2000 characters"),
  sort_order: z.string().regex(/^\d*$/, "Whole number"),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["code", "name", "normal_balance", "description", "sort_order"] as const;
const DEFAULTS = { code: "", name: "", normal_balance: "" as unknown as "debit", description: "", sort_order: "" };

function AccountTypeFormModal({ open, editing, onClose }: { open: boolean; editing: AccountType | null; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [create, createState] = useCreateAccountTypeMutation();
  const [update, updateState] = useUpdateAccountTypeMutation();
  const saving = createState.isLoading || updateState.isLoading;
  const { register, handleSubmit, reset, setError, watch, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULTS });
  const onFail = useSaveErrorHandler(setError, FIELDS, "name", editing ? "Could not update account type" : "Could not create account type");
  const addAnother = useRef(false);
  const code = watch("code");

  useEffect(() => {
    if (open)
      reset(editing ? { code: editing.code, name: editing.name, normal_balance: editing.normal_balance, description: editing.description ?? "", sort_order: String(editing.sort_order) } : DEFAULTS);
  }, [open, editing, reset]);

  const onValid = async (v: Values) => {
    if (saving) return;
    const input = { code: v.code, name: v.name, normal_balance: v.normal_balance, description: v.description || null, ...(v.sort_order !== "" && { sort_order: Number(v.sort_order) }) };
    const res = editing ? await update({ id: editing.id, patch: input }) : await create(input);
    if ("data" in res && res.data) {
      dispatch(showToast({ variant: "success", title: editing ? "Account type updated" : "Account type created", description: `${res.data.code} – ${res.data.name}` }));
      if (!editing && addAnother.current) reset(DEFAULTS);
      else onClose();
    } else onFail(res.error);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="xl"
      icon={<Shapes />}
      title={editing ? `Edit Account Type – ${editing.name}` : "New Account Type"}
      footer={<FormFooter formId="account-type-form" saving={saving} editing={Boolean(editing)} onCancel={onClose} onIntent={(more) => (addAnother.current = more)} />}
    >
      <form id="account-type-form" noValidate onSubmit={handleSubmit(onValid)} className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <FormSection title="Account Type Information" icon={ClipboardList}>
          <div className="grid gap-3">
            <FormInput label="Type Code" required placeholder="e.g. 1" error={errors.code?.message} {...register("code")} />
            <FormInput label="Type Name" required placeholder="e.g. Assets" error={errors.name?.message} {...register("name")} />
            <FormSelect label="Normal Balance" required placeholder="Select…" options={NORMAL_BALANCE_OPTIONS} error={errors.normal_balance?.message} {...register("normal_balance")} />
          </div>
        </FormSection>
        <FormSection title="Behavior & Control" icon={Settings2}>
          <div className="grid gap-3">
            <FormInput label="Display Order" inputMode="numeric" placeholder="0" error={errors.sort_order?.message} {...register("sort_order")} />
            <dl className="grid grid-cols-[minmax(0,120px)_1fr] gap-y-1.5 text-xs">
              <dt className="font-semibold text-neutral-600">Nature</dt>
              <dd className="text-ink-900">: {accountNature(code)}</dd>
              <dt className="font-semibold text-neutral-600">Financial Statement</dt>
              <dd className="text-ink-900">: {financialStatement(code)}</dd>
            </dl>
            <p className="text-[11px] text-neutral-500">Nature and statement follow the type code (1–3 Balance Sheet, 4–5 Income Statement).</p>
          </div>
        </FormSection>
        <FormSection title="Description" icon={FileText} className="md:col-span-2">
          <FormTextarea label="Description" rows={3} placeholder="What accounts of this type represent" error={errors.description?.message} {...register("description")} />
        </FormSection>
      </form>
    </Modal>
  );
}

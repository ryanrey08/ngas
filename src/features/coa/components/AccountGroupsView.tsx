"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList, FolderTree, ListTree, Settings2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
  useCreateAccountGroupMutation,
  useDeleteAccountGroupMutation,
  useGetAccountClassificationsQuery,
  useGetAccountGroupsQuery,
  useGetLedgerAccountsQuery,
  useUpdateAccountGroupMutation,
} from "@/services/api/endpoints/coaRefApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import type { AccountGroup } from "../coaRefTypes";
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
  optBool,
  optNumber,
  useSaveErrorHandler,
} from "./CoaRefShared";

const EMPTY = { search: "", classificationId: "", active: "" };

/** Account Groups tab: `/chart-of-accounts/account-groups` (nested groups under one classification). */
export function AccountGroupsView() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const canManage = userCan(user, "account_groups.manage");
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ open: boolean; editing: AccountGroup | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<{ id: number; label: string } | null>(null);
  const [remove, removeState] = useDeleteAccountGroupMutation();

  const classes = useGetAccountClassificationsQuery({ perPage: 100 });
  const classOptions = useMemo(() => (classes.data?.data ?? []).map((c) => ({ value: String(c.id), label: `${c.code} – ${c.name}` })), [classes.data]);
  const list = useGetAccountGroupsQuery({ page, perPage: REF_PAGE_SIZE, search: applied.search, accountClassificationId: optNumber(applied.classificationId), isActive: optBool(applied.active) });
  const rows = list.data?.data ?? [];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = rows.find((g) => g.id === selectedId) ?? null;
  const accounts = useGetLedgerAccountsQuery({ perPage: 10, accountGroupId: selected?.id ?? 0 }, { skip: !selected });

  usePageCommand("new", () =>
    canManage ? setForm({ open: true, editing: null }) : dispatch(showToast({ variant: "error", title: "Not allowed", description: "You need the account_groups.manage permission." })),
  );
  usePageCommand("export", () => {
    downloadCsv(
      "engas-account-groups.csv",
      rows.map((g) => ({
        "Group Code": g.code,
        "Group Name": g.name,
        "Account Class": g.account_classification?.name ?? "",
        "Parent Group": g.parent ? `${g.parent.code} ${g.parent.name}` : "",
        Description: g.description ?? "",
        Status: g.is_active ? "Active" : "Inactive",
      })),
    );
    dispatch(showToast({ variant: "success", title: "Account groups exported", description: `${rows.length} rows (this page)` }));
  });

  const columns: Column<AccountGroup>[] = [
    { key: "code", header: "Group Code", cell: (g) => <span className="font-mono">{g.code}</span> },
    {
      key: "name",
      header: "Group Name",
      cell: (g) => (
        <span className="font-semibold">
          {g.name}
          {g.is_system && <SystemTag />}
        </span>
      ),
    },
    { key: "class", header: "Account Class", cell: (g) => g.account_classification?.name ?? "—" },
    { key: "description", header: "Description", hideOnMobile: true, cell: (g) => <span className="line-clamp-2 text-neutral-600">{g.description ?? "—"}</span> },
    { key: "status", header: "Status", align: "center", cell: (g) => <ActiveBadge active={g.is_active} /> },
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
        <FormInput label="Account Group Code / Name" placeholder="Search group code or name…" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <FormSelect label="Account Class" placeholder="All Classes" options={classOptions} value={draft.classificationId} onChange={(e) => setDraft({ ...draft, classificationId: e.target.value })} />
        <FormSelect label="Status" placeholder="All" options={ACTIVE_OPTIONS} value={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.value })} />
      </RefFilterCard>

      <RefSplit>
        <SectionCard
          title="Account Groups"
          icon={FolderTree}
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
              getRowId={(g) => String(g.id)}
              caption="Account groups"
              loading={list.isLoading}
              fetching={list.isFetching}
              pageSize={REF_PAGE_SIZE}
              page={page}
              onPageChange={setPage}
              server={{ total: list.data?.meta.total ?? 0, sort: null, onSortChange: () => undefined }}
              onRowClick={(g) => setSelectedId(g.id)}
              selectedId={selected ? String(selected.id) : null}
              emptyState={<EmptyState icon={FolderTree} title="No account groups match your filters" />}
              rowActions={
                canManage
                  ? (g) => (
                      <RowButtons
                        label={g.name}
                        onEdit={() => setForm({ open: true, editing: g })}
                        onDelete={() => setDeleting({ id: g.id, label: `${g.code} – ${g.name}` })}
                        deleteBlocked={g.is_system ? "System groups cannot be deleted" : undefined}
                      />
                    )
                  : undefined
              }
            />
          )}
        </SectionCard>

        <div className="space-y-4">
          <RefDetails
            title="Account Group Details"
            noun="group"
            rows={
              selected
                ? [
                    ["Group Code", <span key="c" className="font-mono">{selected.code}</span>],
                    ["Group Name", selected.name],
                    ["Account Class", selected.account_classification ? `${selected.account_classification.code} – ${selected.account_classification.name}` : "—"],
                    ["Account Type", selected.account_classification?.account_type?.name ?? "—"],
                    ["Parent Group", selected.parent ? `${selected.parent.code} – ${selected.parent.name}` : "—"],
                    ["Description", selected.description ?? "—"],
                    ["Status", <ActiveBadge key="s" active={selected.is_active} />],
                  ]
                : null
            }
          />
          {selected && (
            <RefChildList
              title="Accounts under this Group"
              icon={ListTree}
              total={accounts.data?.meta.total}
              loading={accounts.isLoading}
              columns={["Account Code", "Account Title"]}
              rows={accounts.data?.data ?? []}
              empty="No agency accounts are filed under this group yet."
            />
          )}
        </div>
      </RefSplit>

      <GroupFormModal open={form.open} editing={form.editing} classOptions={classOptions} onClose={() => setForm({ open: false, editing: null })} />
      <DeleteDialog target={deleting} noun="Account group" onClose={() => setDeleting(null)} loading={removeState.isLoading} run={(id) => remove(id)} />
    </>
  );
}

const schema = z.object({
  account_classification_id: z.string().min(1, "Select an account class"),
  parent_id: z.string(),
  code: z.string().trim().min(1, "Group code is required").max(30, "Max 30 characters"),
  name: z.string().trim().min(1, "Group name is required").max(150, "Max 150 characters"),
  description: z.string().trim().max(2000, "Max 2000 characters"),
  sort_order: z.string().regex(/^\d*$/, "Whole number"),
  is_active: z.boolean(),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["account_classification_id", "parent_id", "code", "name", "description", "sort_order", "is_active"] as const;
const DEFAULTS: Values = { account_classification_id: "", parent_id: "", code: "", name: "", description: "", sort_order: "", is_active: true };

function GroupFormModal({ open, editing, classOptions, onClose }: { open: boolean; editing: AccountGroup | null; classOptions: { value: string; label: string }[]; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [create, createState] = useCreateAccountGroupMutation();
  const [update, updateState] = useUpdateAccountGroupMutation();
  const saving = createState.isLoading || updateState.isLoading;
  const { register, handleSubmit, reset, setError, watch, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULTS });
  const onFail = useSaveErrorHandler(setError, FIELDS, "name", editing ? "Could not update account group" : "Could not create account group");
  const addAnother = useRef(false);

  useEffect(() => {
    if (open)
      reset(
        editing
          ? {
              account_classification_id: editing.account_classification ? String(editing.account_classification.id) : "",
              parent_id: editing.parent ? String(editing.parent.id) : "",
              code: editing.code,
              name: editing.name,
              description: editing.description ?? "",
              sort_order: String(editing.sort_order),
              is_active: editing.is_active,
            }
          : DEFAULTS,
      );
  }, [open, editing, reset]);

  // A parent is another group of the same class (the backend refuses cycles with a 422).
  const classId = watch("account_classification_id");
  const siblings = useGetAccountGroupsQuery({ perPage: 100, accountClassificationId: Number(classId) }, { skip: !open || !classId });
  const parentOptions = (siblings.data?.data ?? []).filter((g) => g.id !== editing?.id).map((g) => ({ value: String(g.id), label: `${g.code} – ${g.name}` }));

  const onValid = async (v: Values) => {
    if (saving) return;
    const input = {
      account_classification_id: Number(v.account_classification_id),
      parent_id: v.parent_id ? Number(v.parent_id) : null,
      code: v.code,
      name: v.name,
      description: v.description || null,
      ...(!editing?.is_system && { is_active: v.is_active }),
      ...(v.sort_order !== "" && { sort_order: Number(v.sort_order) }),
    };
    const res = editing ? await update({ id: editing.id, patch: input }) : await create(input);
    if ("data" in res && res.data) {
      dispatch(showToast({ variant: "success", title: editing ? "Account group updated" : "Account group created", description: `${res.data.code} – ${res.data.name}` }));
      if (!editing && addAnother.current) reset({ ...DEFAULTS, account_classification_id: v.account_classification_id });
      else onClose();
    } else onFail(res.error);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="xl"
      icon={<FolderTree />}
      title={editing ? `Edit Account Group – ${editing.name}` : "New Account Group"}
      footer={<FormFooter formId="account-group-form" saving={saving} editing={Boolean(editing)} onCancel={onClose} onIntent={(more) => (addAnother.current = more)} />}
    >
      <form id="account-group-form" noValidate onSubmit={handleSubmit(onValid)} className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <FormSection title="Account Group Information" icon={ClipboardList}>
          <div className="grid gap-3">
            <FormInput label="Group Code" required placeholder="e.g. 1-01-01" error={errors.code?.message} {...register("code")} />
            <FormInput label="Group Name" required placeholder="e.g. Cash on Hand" error={errors.name?.message} {...register("name")} />
            <FormSelect label="Account Class" required placeholder="Select…" options={classOptions} error={errors.account_classification_id?.message} {...register("account_classification_id")} />
            <FormSelect label="Parent Group" placeholder="None (top level)" options={parentOptions} disabled={!classId} error={errors.parent_id?.message} {...register("parent_id")} />
            <FormTextarea label="Description" rows={3} placeholder="What this group covers" error={errors.description?.message} {...register("description")} />
          </div>
        </FormSection>
        <FormSection title="Group Settings" icon={Settings2}>
          <div className="grid gap-3">
            <SwitchField label="Active" hint={editing?.is_system ? "System groups stay active" : undefined} disabled={editing?.is_system} {...register("is_active")} />
            <FormInput label="Display Order" inputMode="numeric" placeholder="0" error={errors.sort_order?.message} {...register("sort_order")} />
          </div>
        </FormSection>
      </form>
    </Modal>
  );
}

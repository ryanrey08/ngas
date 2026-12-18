"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList, FileText, Layers, ListTree, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormInput, FormSelect, FormTextarea } from "@/components/forms";
import { Modal } from "@/components/ui/Modal";
import { errorMessage, fieldErrors } from "@/services/api/errors";
import { useGetAccountTypesQuery } from "@/services/api/endpoints/coaRefApi";
import { useCreateRcaAccountMutation, useUpdateRcaAccountMutation } from "@/services/api/endpoints/rcaApi";
import { useAppDispatch } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import { RCA_LEVEL_LABELS, type RcaAccount, type RcaAccountInput, type RcaLevel, type RcaTreeNode } from "../rcaTypes";
import { FormFooter, FormSection, SwitchField, accountNature, balanceLabel, financialStatement } from "./CoaRefShared";

const schema = z.object({
  account_type_id: z.string().min(1, "Select a classification"),
  parent_id: z.string(),
  code: z.string().trim().min(1, "Account code is required").max(50, "Max 50 characters"),
  uacs_code: z.string().trim().regex(/^(\d{8})?$/, "UACS code must be 8 digits"),
  name: z.string().trim().min(2, "Account title is required").max(255, "Max 255 characters"),
  description: z.string().trim().max(2000, "Max 2000 characters"),
  is_active: z.boolean(),
});
type Values = z.infer<typeof schema>;

const DEFAULTS: Values = { account_type_id: "", parent_id: "", code: "", uacs_code: "", name: "", description: "", is_active: true };

const toForm = (a: RcaAccount): Values => ({
  account_type_id: a.account_type ? String(a.account_type.id) : "",
  parent_id: a.parent_id ? String(a.parent_id) : "",
  code: a.code,
  uacs_code: a.uacs_code ?? "",
  name: a.name,
  description: a.description ?? "",
  is_active: a.is_active,
});

/**
 * New / edit RCA account (`POST` / `PATCH /chart-of-accounts/rca-accounts`). The parent is a heading
 * (classification, sub-class or group) of the same classification; the backend checks the
 * hierarchy and answers field errors, shown under each field. COA's own status comes from the
 * imported list and is not edited here.
 */
export function RcaAccountFormModal({ open, editing, nodes, onClose }: { open: boolean; editing: RcaAccount | null; nodes: RcaTreeNode[]; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [create, createState] = useCreateRcaAccountMutation();
  const [update, updateState] = useUpdateRcaAccountMutation();
  const saving = createState.isLoading || updateState.isLoading;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULTS });

  const addAnother = useRef(false);
  const types = useGetAccountTypesQuery({ perPage: 100 }, { skip: !open });

  useEffect(() => {
    if (open) reset(editing ? toForm(editing) : DEFAULTS);
  }, [open, editing, reset]);

  const typeId = watch("account_type_id");
  const classifications = useMemo(() => nodes.filter((n) => n.level === 1), [nodes]);
  const parents = useMemo(
    () =>
      nodes
        .filter((n) => n.is_heading && String(n.account_type_id) === typeId && n.id !== editing?.id)
        .map((n) => ({ value: String(n.id), label: `${n.code} – ${n.name}${n.level ? ` (${RCA_LEVEL_LABELS[n.level]})` : ""}` })),
    [nodes, typeId, editing?.id],
  );

  const type = (types.data?.data ?? []).find((t) => String(t.id) === typeId);
  const parentId = watch("parent_id");
  const parent = nodes.find((n) => String(n.id) === parentId);
  const level = (parent?.level ? Math.min(parent.level + 1, 4) : parentId ? null : 1) as RcaLevel | null;

  const onValid = async (v: Values) => {
    if (saving) return;
    const input: RcaAccountInput = {
      account_type_id: Number(v.account_type_id),
      parent_id: v.parent_id ? Number(v.parent_id) : null,
      code: v.code,
      uacs_code: v.uacs_code || null,
      name: v.name,
      description: v.description || null,
      is_active: v.is_active,
    };
    const res = editing ? await update({ id: editing.id, patch: input }) : await create(input);
    if ("data" in res && res.data) {
      dispatch(showToast({ variant: "success", title: editing ? "Account updated" : "Account created", description: `${res.data.code} – ${res.data.name}` }));
      if (!editing && addAnother.current) reset({ ...DEFAULTS, account_type_id: v.account_type_id, parent_id: v.parent_id });
      else onClose();
      return;
    }
    const fields = fieldErrors(res.error);
    (Object.keys(fields) as Array<keyof Values>).forEach((k) => setError(k in DEFAULTS ? k : "name", { message: fields[k] }));
    if (!Object.keys(fields).length) dispatch(showToast({ variant: "error", title: editing ? "Could not update account" : "Could not create account", description: errorMessage(res.error) }));
  };

  const info = (rows: [string, string][]) => (
    <dl className="grid grid-cols-[minmax(0,120px)_1fr] gap-y-1.5 text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-semibold text-neutral-600">{k}</dt>
          <dd className="text-ink-900">: {v}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="xl"
      icon={<FileText />}
      title={editing ? `Edit Account – ${editing.code}` : "New Account"}
      description="Accounts imported from COA's object code list keep their UACS code; titles should match the official list."
      footer={<FormFooter formId="rca-account-form" saving={saving} editing={Boolean(editing)} onCancel={onClose} onIntent={(more) => (addAnother.current = more)} />}
    >
      <form id="rca-account-form" noValidate onSubmit={handleSubmit(onValid)} className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <FormSection title="Account Information" icon={ClipboardList} className="md:row-span-2">
          <div className="grid gap-3">
            <FormInput label="Account Code" required placeholder="e.g. 1-01-01-010" error={errors.code?.message} {...register("code")} />
            <FormInput label="UACS Code" placeholder="e.g. 10101010" inputMode="numeric" error={errors.uacs_code?.message} {...register("uacs_code")} />
            <FormInput label="Account Title" required placeholder="e.g. Cash – Collecting Officers" error={errors.name?.message} {...register("name")} />
            <FormSelect
              label="Account Classification"
              required
              placeholder="Select…"
              options={classifications.map((c) => ({ value: String(c.account_type_id), label: `${c.code} – ${c.name}` }))}
              error={errors.account_type_id?.message}
              {...register("account_type_id")}
            />
            <FormSelect label="Parent Account" placeholder="None (top level)" options={parents} disabled={!typeId} error={errors.parent_id?.message} {...register("parent_id")} />
            {info([["Financial Statement", type ? financialStatement(type.code) : "—"]])}
          </div>
        </FormSection>
        <FormSection title="Account Properties" icon={Layers}>
          {info([
            ["Nature", type ? accountNature(type.code) : "—"],
            ["Normal Balance", type ? balanceLabel(type.normal_balance) : "—"],
            ["Account Level", level ? `${level} – ${RCA_LEVEL_LABELS[level]}` : "—"],
          ])}
        </FormSection>
        <FormSection title="Reporting & Control" icon={SlidersHorizontal}>
          <SwitchField label="Active" hint="In use in eNGAS (can be chosen for COA mapping)" {...register("is_active")} />
        </FormSection>
        <FormSection title="Description" icon={ListTree} className="md:col-span-2">
          <FormTextarea label="Description" rows={3} placeholder="What this account records" error={errors.description?.message} {...register("description")} />
        </FormSection>
      </form>
    </Modal>
  );
}

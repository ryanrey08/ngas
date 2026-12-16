"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Save, X } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormInput, FormSelect, FormTextarea } from "@/components/forms";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { errorMessage, fieldErrors } from "@/services/api/errors";
import { useCreateRcaAccountMutation, useUpdateRcaAccountMutation } from "@/services/api/endpoints/rcaApi";
import { useAppDispatch } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";
import { RCA_LEVEL_LABELS, type RcaAccount, type RcaAccountInput, type RcaTreeNode } from "../rcaTypes";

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
      onClose();
      return;
    }
    const fields = fieldErrors(res.error);
    (Object.keys(fields) as Array<keyof Values>).forEach((k) => setError(k in DEFAULTS ? k : "name", { message: fields[k] }));
    if (!Object.keys(fields).length) dispatch(showToast({ variant: "error", title: editing ? "Could not update account" : "Could not create account", description: errorMessage(res.error) }));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      title={editing ? `Edit ${editing.code}` : "New RCA Account"}
      description="Accounts imported from COA's object code list keep their UACS code; titles should match the official list."
      footer={
        <>
          <Button variant="outline" leftIcon={<X />} onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="rca-account-form" variant="blue" leftIcon={<Save />} loading={saving}>
            {editing ? "Save Changes" : "Create Account"}
          </Button>
        </>
      }
    >
      <form id="rca-account-form" noValidate onSubmit={handleSubmit(onValid)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormSelect
          label="Account Classification"
          required
          placeholder="Select…"
          options={classifications.map((c) => ({ value: String(c.account_type_id), label: c.name }))}
          error={errors.account_type_id?.message}
          {...register("account_type_id")}
        />
        <FormSelect label="Parent Account" placeholder="None (top level)" options={parents} error={errors.parent_id?.message} {...register("parent_id")} />
        <FormInput label="Account Code" required placeholder="1-01-01-010" error={errors.code?.message} {...register("code")} />
        <FormInput label="UACS Code" placeholder="10101010" inputMode="numeric" error={errors.uacs_code?.message} {...register("uacs_code")} />
        <FormInput label="Account Title" required containerClassName="sm:col-span-2" error={errors.name?.message} {...register("name")} />
        <FormTextarea label="Account Description" containerClassName="sm:col-span-2" rows={3} error={errors.description?.message} {...register("description")} />
        <label className="flex items-center gap-2 text-sm text-ink-900 sm:col-span-2">
          <input type="checkbox" className="h-4 w-4 rounded border-neutral-300" {...register("is_active")} />
          In use in eNGAS (can be chosen for COA mapping)
        </label>
      </form>
    </Modal>
  );
}

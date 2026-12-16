"use client";

import { Filter, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { Button } from "@/components/ui/Button";
import { SectionCard } from "@/components/ui/SectionCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { errorMessage, errorStatus, fieldErrors } from "@/services/api/errors";
import { useAppDispatch } from "@/store/hooks";
import { showToast } from "@/store/slices/uiSlice";

/** Rows per page on the reference tabs (backend max is 100). */
export const REF_PAGE_SIZE = 25;

export const ACTIVE_OPTIONS = [
  { value: "1", label: "Active" },
  { value: "0", label: "Inactive" },
];

export const NORMAL_BALANCE_OPTIONS = [
  { value: "debit", label: "Debit" },
  { value: "credit", label: "Credit" },
];

export const balanceLabel = (b: string | null | undefined) => (b === "debit" ? "Debit" : b === "credit" ? "Credit" : "—");

export function ActiveBadge({ active }: { active: boolean }) {
  return <StatusBadge status={active ? "Active" : "Inactive"} />;
}

export function SystemTag() {
  return (
    <span className="ml-1.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 uppercase" title="Seeded by the system: cannot be deleted or deactivated">
      System
    </span>
  );
}

/** The "Search / Filter" card every reference tab shares. */
export function RefFilterCard({ children, onSubmit, onReset, columns = "lg:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,1fr))_auto]" }: { children: ReactNode; onSubmit: () => void; onReset: () => void; columns?: string }) {
  return (
    <SectionCard title="Search / Filter" icon={Filter} bodyClassName="p-3">
      <form
        className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${columns}`}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {children}
        <div className="flex items-end gap-2">
          <Button type="submit" variant="blue" leftIcon={<Search />}>
            Search
          </Button>
          <Button variant="outline" leftIcon={<RotateCcw />} onClick={onReset}>
            Reset
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

export function RowButtons({ label, onEdit, onDelete, deleteBlocked }: { label: string; onEdit?: () => void; onDelete?: () => void; deleteBlocked?: string }) {
  return (
    <span className="inline-flex gap-1">
      {onEdit && (
        <button type="button" aria-label={`Edit ${label}`} title="Edit" className="rounded p-1 text-neutral-600 hover:bg-neutral-100" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          aria-label={`Delete ${label}`}
          title={deleteBlocked ?? "Delete"}
          disabled={Boolean(deleteBlocked)}
          className="rounded p-1 text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
          onClick={onDelete}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </span>
  );
}

/**
 * Confirms and runs a DELETE. A 409 (still in use, or a system record) is shown as the backend's
 * own reason; nothing is removed from the screen until the server says it is gone.
 */
export function DeleteDialog({
  target,
  noun,
  onClose,
  run,
  loading,
}: {
  target: { id: number; label: string } | null;
  noun: string;
  onClose: () => void;
  run: (id: number) => Promise<{ error?: unknown }>;
  loading: boolean;
}) {
  const dispatch = useAppDispatch();
  return (
    <ConfirmationDialog
      open={target !== null}
      onClose={onClose}
      loading={loading}
      title={`Delete ${noun}?`}
      confirmLabel="Delete"
      description={
        <>
          <b>{target?.label}</b> will be deleted. This cannot be undone. A record that is still in use cannot be deleted; deactivate it instead.
        </>
      }
      onConfirm={async () => {
        if (!target || loading) return;
        const res = await run(target.id);
        if (res.error) {
          const title = errorStatus(res.error) === 409 ? `This ${noun.toLowerCase()} cannot be deleted` : `Could not delete ${noun.toLowerCase()}`;
          dispatch(showToast({ variant: "error", title, description: errorMessage(res.error) }));
        } else {
          dispatch(showToast({ variant: "success", title: `${noun} deleted`, description: target.label }));
        }
        onClose();
      }}
    />
  );
}

/**
 * Puts a failed save's 422 field errors under their fields (unknown fields go on `fallback`);
 * any other error becomes a toast. Returns nothing; the form stays open.
 */
export function useSaveErrorHandler<V extends FieldValues>(setError: UseFormSetError<V>, fields: readonly string[], fallback: Path<V>, failTitle: string) {
  const dispatch = useAppDispatch();
  return (error: unknown) => {
    const errs = fieldErrors(error);
    const keys = Object.keys(errs);
    keys.forEach((k) => setError((fields.includes(k) ? k : fallback) as Path<V>, { message: errs[k] }));
    if (!keys.length) dispatch(showToast({ variant: "error", title: failTitle, description: errorMessage(error) }));
  };
}

/** `"12"` → 12, `""` → undefined. */
export const optNumber = (v: string) => (v === "" ? undefined : Number(v));
/** `"1"` → true, `"0"` → false, `""` → undefined. */
export const optBool = (v: string) => (v === "" ? undefined : v === "1");

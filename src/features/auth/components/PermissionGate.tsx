"use client";

import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { usePermission } from "@/hooks/usePermission";
import { ROUTES } from "@/lib/constants";
import type { Permission } from "@/types";

/**
 * Route-level permission check for pages opened by direct URL. The sidebar already hides screens
 * the user can't use; this stops the screen itself from rendering (and firing its API requests).
 * It is a convenience only: the backend still authorises every request and answers 403.
 */
export function PermissionGate({ permission, children }: { permission: Permission; children: ReactNode }) {
  const allowed = usePermission(permission);
  if (allowed) return <>{children}</>;
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <ShieldAlert className="h-6 w-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-base font-bold text-ink-900">Access denied</h1>
      <p className="mt-1 max-w-sm text-sm text-neutral-500">You don&apos;t have permission to open this page. Contact your eNGAS administrator if you need access.</p>
      <Link href={ROUTES.dashboard} className="mt-4 text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline">
        Back to Home
      </Link>
    </div>
  );
}

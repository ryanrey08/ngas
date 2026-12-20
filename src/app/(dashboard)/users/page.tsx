import type { Metadata } from "next";
import { PermissionGate } from "@/features/auth/components/PermissionGate";
import { UsersView } from "@/features/users/components/UsersView";

export const metadata: Metadata = { title: "Users & Roles" };

export default function UsersPage() {
  return (
    <PermissionGate permission="users:manage">
      <UsersView />
    </PermissionGate>
  );
}

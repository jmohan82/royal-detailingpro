"use client";

import { RolePermissionsEditor } from "@/components/users/role-permissions-editor";
import { UserForm } from "@/components/users/user-form";
import { UserList } from "@/components/users/user-list";
import { useBusinessProfile } from "@/hooks/use-business-profile";
import { useSubscription } from "@/hooks/use-subscription";
import { useUsers } from "@/hooks/use-users";
import { staffLimit } from "@/lib/subscription";
import { useAuthStore } from "@/store/auth-store";

export function UsersScreen() {
  const currentUser = useAuthStore((state) => state.user);
  const { users, loading, error } = useUsers(currentUser?.businessId);
  const { profile } = useBusinessProfile(currentUser?.businessId);
  const { subscription } = useSubscription(currentUser?.businessId);
  const activeCount = users.filter((user) => user.active).length;

  return (
    <div className="flex flex-col gap-4">
      <UserForm staffLimit={staffLimit(subscription)} activeCount={activeCount} />
      {error && (
        <p className="text-sm text-destructive">
          Couldn&apos;t load users. Check your connection and reload.
        </p>
      )}
      <UserList users={users} loading={loading} currentUserId={currentUser?.uid} />
      {currentUser && <RolePermissionsEditor businessId={currentUser.businessId} profile={profile} />}
    </div>
  );
}

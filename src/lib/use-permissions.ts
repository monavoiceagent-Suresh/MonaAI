import { useQuery } from "@tanstack/react-query";
import { useAuthSession } from "@/lib/auth";
import { defaultRolePermissions, type Permissions } from "@/lib/role-permissions";
import { getMyPermissions } from "@/lib/role-permissions.functions";

/** What the signed-in person can do. While loading (or on error) everything reads as allowed, so a slow
 * request never flashes a feature away; the server enforces the real permissions regardless. */
export function usePermissions(): Permissions {
  const { user } = useAuthSession();
  const { data } = useQuery({
    queryKey: ["my-permissions", user?.id],
    queryFn: () => getMyPermissions(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });
  return data ?? defaultRolePermissions.admin;
}

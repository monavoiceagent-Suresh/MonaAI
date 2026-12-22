import { useQuery } from "@tanstack/react-query";
import { getWorkspaceServices } from "@/lib/tenant-services.functions";
import { resolveTenantServices, type TenantServices } from "@/lib/tenant-services";

export const WORKSPACE_SERVICES_KEY = ["workspace-services"];

/** The signed-in workspace's services. While loading (or on error) everything reads as enabled, so a slow
 * request never flashes a feature away; the server enforces the real switch regardless. */
export function useWorkspaceServices(): TenantServices {
  const { data } = useQuery({
    queryKey: WORKSPACE_SERVICES_KEY,
    queryFn: () => getWorkspaceServices(),
    staleTime: 60_000,
  });
  return data ?? resolveTenantServices(null);
}

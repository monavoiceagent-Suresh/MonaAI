import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  defaultRolePermissions,
  permissionInfo,
  permissionKeys,
  withRequirements,
  workspaceRoles,
  type PermissionKey,
  type RolePermissions,
  type WorkspaceRole,
} from "@/lib/role-permissions";
import { getRolePermissions, setRolePermissions } from "@/lib/role-permissions.functions";
import { tenantServiceInfo } from "@/lib/tenant-services";
import { getTenantServices } from "@/lib/tenant-services.functions";

const roleLabels: Record<WorkspaceRole, string> = { admin: "Admin", user: "User" };
const groups = [...new Set(permissionKeys.map((key) => permissionInfo[key].group))];

/** Super Admin only: what this tenant's admins and users can each see and do. */
export function TenantPermissions({ clientId }: { clientId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["super-admin-role-permissions", clientId];
  const result = useQuery({ queryKey, queryFn: () => getRolePermissions({ data: { clientId } }) });
  // Same key as TenantServices, so saving services there updates the notes here.
  const services = useQuery({
    queryKey: ["super-admin-tenant-services", clientId],
    queryFn: () => getTenantServices({ data: { clientId } }),
  });
  const [draft, setDraft] = useState<RolePermissions | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (result.data) setDraft(result.data);
  }, [result.data]);

  if (result.isError) {
    return (
      <div className="space-y-3 py-6 text-center">
        <p className="text-sm text-destructive">Couldn't load this tenant's permissions.</p>
        <Button variant="outline" onClick={() => result.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  if (!draft)
    return <p className="py-6 text-center text-sm text-muted-foreground">Loading permissions…</p>;

  const dirty = JSON.stringify(draft) !== JSON.stringify(result.data);
  const isDefault = JSON.stringify(draft) === JSON.stringify(defaultRolePermissions);

  const change = (role: WorkspaceRole, key: PermissionKey, on: boolean) =>
    setDraft((d) => (d ? { ...d, [role]: withRequirements({ ...d[role], [key]: on }) } : d));

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      queryClient.setQueryData(
        queryKey,
        await setRolePermissions({ data: { clientId, permissions: draft } }),
      );
      toast.success("Permissions saved. They apply from each person's next action.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save permissions.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th scope="col" className="p-4 font-medium">
                Feature
              </th>
              {workspaceRoles.map((role) => (
                <th key={role} scope="col" className="w-20 p-4 text-center font-medium">
                  {roleLabels[role]}
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group} className="border-b border-border last:border-0">
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={3}
                  className="px-4 pb-1 pt-4 text-left text-xs font-semibold text-muted-foreground"
                >
                  {group}
                </th>
              </tr>
              {permissionKeys
                .filter((key) => permissionInfo[key].group === group)
                .map((key) => {
                  const { label, requires, service } = permissionInfo[key];
                  const serviceOff = service && services.data && !services.data[service];
                  return (
                    <tr key={key}>
                      <th scope="row" className="px-4 py-2.5 text-left font-normal text-foreground">
                        {label}
                        {serviceOff && (
                          <span className="block text-xs text-muted-foreground">
                            No effect: {tenantServiceInfo[service].label} is off for this tenant.
                          </span>
                        )}
                      </th>
                      {workspaceRoles.map((role) => (
                        <td key={role} className="px-4 py-2.5 text-center">
                          <Switch
                            checked={draft[role][key]}
                            disabled={saving || (requires !== undefined && !draft[role][requires])}
                            onCheckedChange={(on) => change(role, key, on)}
                            aria-label={`${roleLabels[role]}: ${label}`}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void save()} disabled={!dirty || saving}>
          <Save />
          {saving ? "Saving…" : "Save permissions"}
        </Button>
        <Button
          variant="outline"
          disabled={isDefault || saving}
          onClick={() => setDraft(defaultRolePermissions)}
        >
          <RotateCcw /> Reset to defaults
        </Button>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getTenantServices, setTenantServices } from "@/lib/tenant-services.functions";
import { tenantServiceInfo, tenantServiceKeys, type TenantServices as Services } from "@/lib/tenant-services";

/** Super Admin only: which services this tenant's workspace has. */
export function TenantServices({ clientId }: { clientId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["super-admin-tenant-services", clientId];
  const result = useQuery({ queryKey, queryFn: () => getTenantServices({ data: { clientId } }) });
  const [draft, setDraft] = useState<Services | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  // True after a save whose engine update partly failed: saving again (unchanged) retries it.
  const [needsRetry, setNeedsRetry] = useState(false);

  useEffect(() => {
    if (!result.data) return;
    setDraft(result.data);
    setSaved(JSON.stringify(result.data));
  }, [result.data]);

  if (result.isError) {
    return (
      <div className="space-y-3 py-6 text-center">
        <p className="text-sm text-destructive">Couldn't load this tenant's services.</p>
        <Button variant="outline" onClick={() => result.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  if (!draft) return <p className="py-6 text-center text-sm text-muted-foreground">Loading services…</p>;

  const dirty = JSON.stringify(draft) !== saved;

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const outcome = await setTenantServices({ data: { clientId, services: draft } });
      if (!outcome.ok || !outcome.services) {
        toast.error(outcome.reason ?? "Couldn't save services.");
        return;
      }
      setSaved(JSON.stringify(outcome.services));
      setDraft(outcome.services);
      await queryClient.invalidateQueries({ queryKey });
      const failures = outcome.inboundFailures.length + outcome.campaignFailures.length;
      setNeedsRetry(failures > 0);
      if (failures) {
        toast.warning(
          `Saved, but ${failures} item(s) could not be updated on the voice engine. Use "Retry engine sync" to try again.`,
        );
      } else {
        toast.success("Services saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-border rounded-2xl border border-border">
        {tenantServiceKeys.map((key) => (
          <li key={key} className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="font-medium text-foreground">{tenantServiceInfo[key].label}</p>
              <p className="text-sm text-muted-foreground">{tenantServiceInfo[key].description}</p>
            </div>
            <Switch
              checked={draft[key]}
              onCheckedChange={(on) => setDraft((d) => (d ? { ...d, [key]: on } : d))}
              aria-label={tenantServiceInfo[key].label}
            />
          </li>
        ))}
      </ul>
      <Button onClick={save} disabled={(!dirty && !needsRetry) || saving}>
        <Save className="mr-2 h-4 w-4" />
        {saving ? "Saving…" : dirty || !needsRetry ? "Save services" : "Retry engine sync"}
      </Button>
    </div>
  );
}

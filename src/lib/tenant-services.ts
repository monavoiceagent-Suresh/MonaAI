// Browser-safe: the services a Super Admin can switch on or off for each tenant.
export const tenantServiceKeys = [
  "inbound",
  "outbound",
  "recording",
  "missedCallbacks",
  "leadExport",
  "personaBuilder",
] as const;
export type TenantServiceKey = (typeof tenantServiceKeys)[number];
export type TenantServices = Record<TenantServiceKey, boolean>;

export const tenantServiceInfo: Record<TenantServiceKey, { label: string; description: string }> = {
  inbound: {
    label: "Inbound calling",
    description:
      "Inbound Numbers page and answering calls. Turning it off takes this tenant's live numbers off the engine.",
  },
  outbound: {
    label: "Outbound campaigns",
    description:
      "Campaigns, starting dispatch, test calls and the Outbound Calls page. Turning it off pauses running campaigns.",
  },
  recording: {
    label: "Call recording",
    description: "Playing back call recordings in the call journal.",
  },
  missedCallbacks: {
    label: "Missed-callback follow-up",
    description: "The Missed Callbacks page: people who asked to be called back.",
  },
  leadExport: {
    label: "Voice-lead export",
    description: "Downloading the voice-lead directory as CSV.",
  },
  personaBuilder: {
    label: "Persona builder",
    description: "Creating new personas on the Prompts page. Existing personas stay editable.",
  },
};

/** Stored JSON -> every key resolved. Anything not explicitly `false` is enabled. */
export function resolveTenantServices(stored: unknown): TenantServices {
  const source =
    stored && typeof stored === "object" && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    tenantServiceKeys.map((key) => [key, source[key] !== false]),
  ) as TenantServices;
}

/** Workspace pages (WorkspaceShell `active` label) that belong to a service. */
export const servicePageLabels: Record<string, TenantServiceKey> = {
  "Inbound Numbers": "inbound",
  Campaigns: "outbound",
  "Outbound Calls": "outbound",
  "Missed Callbacks": "missedCallbacks",
};

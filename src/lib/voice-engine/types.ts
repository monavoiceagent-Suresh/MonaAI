// Typed boundary to the separately deployed Python voice engine (the `agent` service).
// Nothing here implements ASR/LLM/TTS/telephony.
//
// The engine implements every route below (agent/app/api.py, agent/app/dispatch.py): bearer
// authentication (`Authorization: Bearer <its APP_SECRET_KEY>`), `GET /health`,
// `POST /campaigns/dispatch`, `GET /jobs/{id}`, `POST /jobs/{id}/cancel`, and signed webhook
// events delivered to `webhookUrl`. Every dispatch carries a copy of the persona (`persona`); the
// engine's calls for that campaign say exactly that copy. The voice is the engine agent's own setting.

/** Exactly what the engine's `GET /health` returns (it answers 500 if its database is down). */
export interface VoiceEngineHealth {
  status: "ok";
  active_calls: number;
  outbound_dispatch_version?: number;
}

/** The conversation shapes the engine knows (agent/app/models.py `Workflow`). */
export const engineWorkflows = [
  "general",
  "faq",
  "appointment",
  "order",
  "lead_qualification",
] as const;
export type EngineWorkflow = (typeof engineWorkflows)[number];

/** A copy of the Prompts-page persona as it was when a campaign was started or a route published. */
export interface PersonaSnapshot {
  key: string;
  name: string;
  language: "en" | "hi" | "ta" | "te";
  workflow: EngineWorkflow;
  instructions: string;
  greeting: string;
  knowledge: string;
  // Speech Recognition Prompting: vocabulary the engine sends to its ASR provider as keyterms, never to the
  // LLM (agent/app/recognition.py). Omitted/empty means standard recognition, exactly as before.
  recognitionHints?: string;
  version: number;
  // The workspace's own Call Outcome Rules, current when this was sent. Empty/omitted means the engine
  // classifies into its own fixed per-workflow list, exactly as before these existed.
  outcomeRules?: { name: string; definition: string }[];
  outcomeFallback?: string;
  // The resolved Persona -> Workspace -> Global provider choice (voice-provider-settings.functions.ts).
  // Omitted at every tier means the engine's own global default, exactly as before these existed.
  asrProvider?: "elevenlabs_scribe" | "deepgram_nova3";
  asrFallbackProvider?: "elevenlabs_scribe" | "deepgram_nova3";
  ttsProvider?: "bakbak" | "elevenlabs_premium" | "elevenlabs_standard" | "deepgram_aura" | "sarvam" | "cartesia";
  ttsFallbackProvider?: "bakbak" | "elevenlabs_premium" | "elevenlabs_standard" | "deepgram_aura" | "sarvam" | "cartesia";
  // The workspace's OpenRouter models (Super Admin). Omitted = the engine's OPENROUTER_MODEL /
  // LLM_FALLBACK_MODEL. No provider is sent: OpenRouter is the engine's only LLM gateway.
  llmModel?: string;
  llmFallbackModel?: string;
}

/** `PUT /inbound/routes`: which persona answers a dialled number. `version` rises with every publish. */
export interface InboundRoutePublishRequest {
  phone: string;
  clientId: string;
  version: number;
  active: boolean;
  persona: PersonaSnapshot;
}

export type InboundPublishResult =
  | { kind: "applied" }
  | { kind: "unchanged" }
  | { kind: "stale"; currentVersion: number }
  | { kind: "rejected"; code: string; message: string };

/** `GET /inbound/routes/{phone}` */
export interface InboundRouteState {
  phone: string;
  clientId: string;
  version: number;
  active: boolean;
  personaKey: string;
  personaVersion: number;
  workflow: EngineWorkflow;
  status: "current";
}

/** ElevenLabs' own expressiveness controls for a chosen voice (0-1 each). Any field omitted keeps the
 * engine's fixed default for that field, exactly as before this existed. */
export interface VoiceToneSettings {
  stability?: number;
  similarityBoost?: number;
  style?: number;
}

export interface DispatchCampaignRequest {
  idempotencyKey: string;
  campaignId: string;
  clientId: string;
  persona: PersonaSnapshot;
  callingWindow: { start: string; end: string };
  retryPolicy: { maxTries: number; retryGapMinutes: number; callbackWindowDays: number };
  leads: { id: string; phone: string; name: string; attempts?: number; nextAttemptAt?: string }[];
  webhookUrl: string;
  notBefore?: string;
  /** The campaign's own voice choice, from GET /voices. Both or neither; omitted keeps the agent's current voice. */
  voiceId?: string;
  ttsModelId?: string;
  /** The campaign's own tone for that voice; omitted keeps the engine's fixed default tone. */
  voiceSettings?: VoiceToneSettings;
  /** The tenant's own resolved, validated outbound caller ID (M1 number inventory), snapshotted
   * on the engine's job: once accepted, calls for this job always present as this number, even if
   * the assignment changes afterwards. Omitted keeps the engine's own global default, exactly as
   * before this field existed. */
  callerId?: string;
}

/** `PUT /tenants`: Mona's own record of one tenant, synced to the engine so it can reject a
 * client_id it has never heard of or one Mona has suspended (app/tenants.py). */
export interface TenantSyncRequest {
  id: string;
  name: string;
  status: "active" | "suspended";
}

export type DispatchCampaignResponse =
  | { engineJobId: string; status: "accepted"; reason?: string | null }
  | { engineJobId: string | null; status: "rejected"; reason?: string | null };

export type EngineJobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface JobStatusResponse {
  engineJobId: string;
  status: EngineJobStatus;
  callsCompleted: number;
  callsFailed: number;
}

export type VoiceEngineEventType =
  | "call.started"
  | "call.completed"
  | "call.failed"
  | "job.completed"
  | "job.cancelled"
  | "job.failed";

/** What one finished call attempt means for its lead. "queued" = interrupted by a cancel, left for later. */
export type LeadState = "done" | "retry" | "exhausted" | "queued";

export interface VoiceEngineEvent {
  eventId: string;
  eventType: VoiceEngineEventType;
  engineJobId: string;
  occurredAt: string;
  data: {
    engineCallId?: string;
    leadId?: string;
    leadPhone?: string;
    callerNumber?: string;
    outcome?: string;
    durationSeconds?: number;
    attempt?: number;
    leadState?: LeadState;
    nextAttemptAt?: string;
    transcriptUrl?: string;
    /** An opaque engine call id, not a link (see inbound-events.ts). */
    transcriptRef?: string;
    minutesUsed?: number;
    errorMessage?: string;
  };
}

/** `GET /calls/{id}` (the engine's existing call detail), reduced to what Mona reads. */
export interface EngineCallDetail {
  id: number;
  direction: "inbound" | "outbound";
  from_number: string | null;
  to_number: string | null;
  turns: { idx: number; user_text: string | null; agent_text: string }[];
}

/** `POST /calls/test`: one persona-pinned test; Mona supplies a key and callback for durable execution. */
export interface TestCallRequest {
  clientId: string;
  persona: PersonaSnapshot;
  to: string;
  contactName?: string | null;
  idempotencyKey?: string;
  webhookUrl?: string;
  voiceId?: string;
  ttsModelId?: string;
  voiceSettings?: VoiceToneSettings;
}

/** The engine's reply to `POST /calls/test`, reduced to what the test-call control shows. Snake_case: this is
 * the engine's general call-record shape (`GET /calls/{id}`), not the camelCase dispatch contract. */
export interface TestCallResult {
  id: number;
  status: string;
  exotel_call_sid: string | null;
  to_number: string | null;
  contact_name: string | null;
}

export type TestCallOutcome =
  | { kind: "queued"; engineJobId: string }
  | { kind: "placed"; call: TestCallResult }
  | { kind: "rejected"; message: string };

/** `GET /voices`: one real voice the configured TTS provider has right now. Never hardcoded. */
export interface EngineVoiceOption {
  voiceId: string;
  name: string;
  language: string | null;
  modelId: string | null;
}

export interface EngineVoicesResult {
  provider: "bakbak" | "elevenlabs" | "deepgram" | "sarvam" | "cartesia";
  voices: EngineVoiceOption[];
}

/** `GET /llm/options`: the LLM providers the engine has keys for, and the models each offers right now. */
export interface EngineLlmOptions {
  providers: "openrouter"[];
  defaultProvider: "openrouter";
  defaultModels: Partial<Record<"openrouter", string>>;
  /** The engine's LLM_FALLBACK_MODEL ("" when it has none). Older engines omit it. */
  defaultFallbackModel?: string;
  /** Only models the engine judged able to serve a call (streamed text output). */
  models: Partial<Record<"openrouter", { id: string; name: string }[]>>;
}

/** `POST /llm/validate`: whether a primary/fallback OpenRouter model pair can serve calls. */
export interface EngineLlmValidation {
  ok: boolean;
  primaryModel: string;
  fallbackModel: string;
  problems: string[];
}

/** `GET /capacity` (M3): live M2 allocator state, for the Super Admin capacity view. */
export interface TenantCapacity {
  clientId: string;
  connected: number;
  reserved: number;
  queuedLeads: number;
}

export interface EngineCapacity {
  maxConcurrentCalls: number;
  inboundReservedCalls: number;
  occupied: number;
  connected: number;
  reserved: number;
  inboundOccupied: number;
  outboundOccupied: number;
  unattributed?: number;
  staleReserved: number;
  stuckReleasing: number;
  tenants: TenantCapacity[];
}

/** `GET /inbound/unrouted`: a dialled number that calls reached with no published route. */
export interface UnroutedNumber {
  /** Digits, country code first (no +). */
  phone: string;
  rawExample: string;
  calls: number;
  firstSeen: string;
  lastSeen: string;
  answeredBy: "default_agent" | "refused";
}

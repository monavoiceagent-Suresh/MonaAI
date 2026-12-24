// Real, provider-backed voices for the campaign wizard's voice picker (GET /voices on the engine).
// Never a hardcoded list: if the engine or the provider is unreachable, this degrades to an empty list
// with a reason instead of throwing, so the rest of the wizard stays usable.
import type { PrismaClient } from "@prisma/client";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAuth } from "@/lib/auth.server";
import { engineErrorReason, listEngineVoices, previewEngineVoice } from "@/lib/voice-engine/client";
import type { EngineVoicesResult } from "@/lib/voice-engine/types";
import { db } from "@/lib/db.server";
import { assertPermission } from "@/lib/role-permissions.server";
import { currentWorkspaceClient } from "@/lib/workspace.functions";
import { getVoiceProviderSettingsForClient } from "@/lib/voice-provider-settings.functions";

export type VoiceOptionsResult =
  ({ ok: true } & EngineVoicesResult) | { ok: false; reason: string };

/** `ttsProvider` is the workspace's own TTS choice (Super Admin); omitted lists the engine's global provider. */
export async function listVoiceOptions(ttsProvider?: string | null): Promise<VoiceOptionsResult> {
  try {
    const result = await listEngineVoices(ttsProvider ?? undefined);
    return { ok: true, provider: result.provider, voices: result.voices };
  } catch (error) {
    return { ok: false, reason: engineErrorReason(error) };
  }
}

export const getVoiceOptions = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const workspace = await currentWorkspaceClient(db, context.userId);
    const settings = workspace
      ? await getVoiceProviderSettingsForClient(db, workspace.id)
      : null;
    return listVoiceOptions(settings?.ttsProvider);
  });

const AUDIO_HEADERS = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
} as const;

/** The voice's cached sample, fetching and storing it from the engine on a first request for
 * that voice. Shared across every tenant: the engine always previews the same fixed line for a
 * given voice, so there is nothing to gain from caching it per-workspace. */
export async function previewVoiceFor(
  database: PrismaClient,
  userId: string,
  voiceId: string,
): Promise<Response> {
  if (!(await currentWorkspaceClient(database, userId))) return new Response(null, { status: 404 });

  const cached = await database.voicePreviewCache.findUnique({ where: { voiceId } });
  if (cached) {
    return new Response(cached.audio, {
      headers: { "content-type": cached.contentType, ...AUDIO_HEADERS },
    });
  }

  try {
    const fromEngine = await previewEngineVoice(voiceId);
    if (!fromEngine.ok) return fromEngine;
    const contentType = fromEngine.headers.get("content-type") ?? "audio/mpeg";
    const audio = Buffer.from(await fromEngine.arrayBuffer());
    // Caching is a cost-saving nicety, not something the preview should fail over: a write race
    // or a transient DB error just means the next preview of this voice calls the engine again.
    await database.voicePreviewCache
      .upsert({
        where: { voiceId },
        create: { voiceId, contentType, audio },
        update: { contentType, audio },
      })
      .catch(() => {});
    return new Response(audio, { headers: { "content-type": contentType, ...AUDIO_HEADERS } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

export const previewVoice = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator(z.object({ voiceId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }))
  .handler(async ({ context, data }) => {
    await assertPermission(db, context.userId, "campaigns.manage");
    return previewVoiceFor(db, context.userId, data.voiceId);
  });

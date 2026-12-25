import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

import { requireAuth } from "@/lib/auth.server";
import { db } from "@/lib/db.server";
import { assertPermission } from "@/lib/role-permissions.server";
import { currentWorkspaceClient } from "@/lib/workspace.functions";

export async function listLeadsFor(database: PrismaClient, userId: string, campaignId: string) {
  const client = await currentWorkspaceClient(database, userId);
  if (!client) return { client: null, leads: [], sheets: [] };
  const [leads, sheets] = await Promise.all([
    database.lead.findMany({
      where: { clientId: client.id, campaignId },
      // One upload shares a timestamp; the id keeps rows from moving between pages on a refresh.
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    database.leadSheet.findMany({
      where: { clientId: client.id, campaignId },
      orderBy: { createdAt: "desc" },
      select: { id: true, fileName: true, createdAt: true },
    }),
  ]);
  return { client, leads, sheets };
}

const importLeadsSchema = z.object({
  campaignId: z.string().uuid(),
  rows: z
    .array(
      z.object({
        name: z.string().trim().max(100),
        phone: z.string().regex(/^\+?\d{7,15}$/),
      }),
    )
    .min(1)
    .max(5000),
  // An uploaded file is recorded under sheetName; sheetId adds more contacts to an earlier upload.
  sheetName: z.string().trim().min(1).max(200).optional(),
  sheetId: z.string().uuid().optional(),
});
export type ImportLeadsInput = z.infer<typeof importLeadsSchema>;

/** Re-importing the same contacts is safe: duplicates per campaign are skipped by the unique key. */
export async function importLeadsFor(
  database: PrismaClient,
  userId: string,
  input: ImportLeadsInput,
) {
  const client = await currentWorkspaceClient(database, userId);
  if (!client) throw new Error("Your account isn't linked to a workspace yet.");

  const campaign = await database.campaign.findFirst({
    where: { id: input.campaignId, clientId: client.id },
    select: { id: true },
  });
  if (!campaign) throw new Error("Campaign not found.");

  if (input.sheetId) {
    const sheet = await database.leadSheet.findFirst({
      where: { id: input.sheetId, campaignId: campaign.id, clientId: client.id },
      select: { id: true },
    });
    if (!sheet) throw new Error("That sheet no longer exists.");
  }

  const imported = await database.$transaction(async (tx) => {
    const newSheet =
      !input.sheetId && input.sheetName
        ? await tx.leadSheet.create({
            data: { clientId: client.id, campaignId: campaign.id, fileName: input.sheetName },
            select: { id: true },
          })
        : null;
    const sheetId = input.sheetId ?? newSheet?.id ?? null;
    const result = await tx.lead.createMany({
      data: input.rows.map((row) => ({
        clientId: client.id,
        campaignId: campaign.id,
        sheetId,
        name: row.name || "—",
        phone: row.phone,
      })),
      skipDuplicates: true,
    });
    // Every contact was already in the campaign: don't list an empty sheet.
    if (newSheet && result.count === 0) await tx.leadSheet.delete({ where: { id: newSheet.id } });
    return result.count;
  });
  return { imported, submitted: input.rows.length };
}

/**
 * Deletes an uploaded sheet with the contacts it added (sheetId null: the contacts that belong to no
 * sheet). Refused while the engine may still be dialling them, because it holds its own copy of the list.
 */
export async function deleteLeadSheetFor(
  database: PrismaClient,
  userId: string,
  input: { campaignId: string; sheetId: string | null },
) {
  const client = await currentWorkspaceClient(database, userId);
  if (!client) throw new Error("Your account isn't linked to a workspace yet.");

  const campaign = await database.campaign.findFirst({
    where: { id: input.campaignId, clientId: client.id },
    select: { id: true, status: true },
  });
  if (!campaign) throw new Error("Campaign not found.");
  if (campaign.status === "Active") {
    throw new Error("Pause the campaign before deleting contacts.");
  }
  const unstopped = await database.voiceEngineJob.findFirst({
    where: {
      campaignId: campaign.id,
      clientId: client.id,
      // Acceptance unconfirmed, or accepted by the engine but not saved here: calls may still go out.
      OR: [
        { status: "pending", engineJobId: null },
        { status: "failed", engineJobId: { not: null } },
      ],
    },
    select: { id: true },
  });
  if (unstopped) {
    throw new Error(
      "This campaign has a call batch that isn't confirmed stopped. Start it, then pause it, and try again.",
    );
  }

  const where = { clientId: client.id, campaignId: campaign.id };
  return database.$transaction(async (tx) => {
    const { count } = await tx.lead.deleteMany({ where: { ...where, sheetId: input.sheetId } });
    if (input.sheetId) {
      const sheet = await tx.leadSheet.deleteMany({ where: { ...where, id: input.sheetId } });
      if (sheet.count === 0) throw new Error("That sheet no longer exists.");
    }
    return { deleted: count };
  });
}

export const listLeads = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .validator(z.object({ campaignId: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    await assertPermission(db, context.userId, "campaigns.view");
    return listLeadsFor(db, context.userId, data.campaignId);
  });

export const importLeads = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator(importLeadsSchema)
  .handler(async ({ context, data }) => {
    await assertPermission(db, context.userId, "campaigns.leads");
    return importLeadsFor(db, context.userId, data);
  });

export const deleteLeadSheet = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator(z.object({ campaignId: z.string().uuid(), sheetId: z.string().uuid().nullable() }))
  .handler(async ({ context, data }) => {
    await assertPermission(db, context.userId, "campaigns.manage");
    return deleteLeadSheetFor(db, context.userId, data);
  });

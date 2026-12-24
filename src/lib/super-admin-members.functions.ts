// Super Admin management of the people in one tenant: admins and users (see role-permissions.ts).
// Like super-admin-tenants.functions.ts, every server function here uses requireSuperAdmin.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

import { requireSuperAdmin } from "@/lib/auth.server";
import { db } from "@/lib/db.server";
import { isUniqueViolation } from "@/lib/db-errors";
import { issueInvitation, type InvitationDispatch } from "@/lib/invitations.functions";

export type MemberRole = "owner" | "viewer";

export interface TenantMember {
  userId: string;
  email: string;
  fullName: string;
  role: string;
  /** False until they have set a password from their invitation. */
  activated: boolean;
}

export async function listTenantMembersFor(
  database: PrismaClient,
  clientId: string,
): Promise<TenantMember[]> {
  const members = await database.clientMember.findMany({
    where: { clientId },
    orderBy: { createdAt: "asc" },
    select: {
      userId: true,
      role: true,
      user: { select: { email: true, fullName: true, passwordHash: true } },
    },
  });
  return members.map((m) => ({
    userId: m.userId,
    email: m.user.email,
    fullName: m.user.fullName,
    role: m.role,
    activated: Boolean(m.user.passwordHash),
  }));
}

const addSchema = z.object({
  clientId: z.string().uuid(),
  fullName: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().max(255).email(),
  role: z.enum(["owner", "viewer"]),
});
export type AddMemberInput = z.infer<typeof addSchema>;

export async function addTenantMemberFor(
  database: PrismaClient,
  superAdminUserId: string,
  input: AddMemberInput,
): Promise<{ ok: true; invitation: InvitationDispatch } | { ok: false; reason: string }> {
  const client = await database.client.findUnique({
    where: { id: input.clientId },
    select: { name: true },
  });
  if (!client) return { ok: false, reason: "Tenant not found." };

  let userId: string;
  try {
    const member = await database.clientMember.create({
      data: {
        client: { connect: { id: input.clientId } },
        role: input.role,
        invitedEmail: input.email,
        user: { create: { email: input.email, fullName: input.fullName } },
      },
      select: { userId: true },
    });
    userId = member.userId;
  } catch (error) {
    if (isUniqueViolation(error, "email")) {
      return { ok: false, reason: "An account with that email already exists." };
    }
    throw error;
  }
  console.log(
    `[super-admin] member added: client=${input.clientId} role=${input.role} by=${superAdminUserId}`,
  );
  const invitation = await issueInvitation(database, {
    clientId: input.clientId,
    userId,
    email: input.email,
    fullName: input.fullName,
    businessName: client.name,
    invitedBy: superAdminUserId,
    role: input.role,
  });
  return { ok: true, invitation };
}

const removeSchema = z.object({ clientId: z.string().uuid(), userId: z.string().uuid() });
export type RemoveMemberInput = z.infer<typeof removeSchema>;

/** Deletes the account (and with it its sessions) unless it also belongs to another tenant.
 * A tenant's last admin cannot be removed. */
export async function removeTenantMemberFor(
  database: PrismaClient,
  superAdminUserId: string,
  input: RemoveMemberInput,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const member = await database.clientMember.findUnique({
    where: { clientId_userId: { clientId: input.clientId, userId: input.userId } },
    select: { role: true },
  });
  if (!member) return { ok: false, reason: "That user isn't in this tenant." };
  if (member.role === "owner") {
    const owners = await database.clientMember.count({
      where: { clientId: input.clientId, role: "owner" },
    });
    if (owners <= 1) return { ok: false, reason: "A tenant needs at least one admin." };
  }
  await database.clientMember.delete({
    where: { clientId_userId: { clientId: input.clientId, userId: input.userId } },
  });
  await database.invitation.deleteMany({
    where: { clientId: input.clientId, userId: input.userId },
  });
  await database.user.deleteMany({
    where: { id: input.userId, isSuperAdmin: false, memberships: { none: {} } },
  });
  console.log(`[super-admin] member removed: client=${input.clientId} by=${superAdminUserId}`);
  return { ok: true };
}

export const listTenantMembers = createServerFn({ method: "GET" })
  .middleware([requireSuperAdmin])
  .validator(z.object({ clientId: z.string().uuid() }))
  .handler(({ data }) => listTenantMembersFor(db, data.clientId));

export const addTenantMember = createServerFn({ method: "POST" })
  .middleware([requireSuperAdmin])
  .validator(addSchema)
  .handler(({ context, data }) => addTenantMemberFor(db, context.userId, data));

export const removeTenantMember = createServerFn({ method: "POST" })
  .middleware([requireSuperAdmin])
  .validator(removeSchema)
  .handler(({ context, data }) => removeTenantMemberFor(db, context.userId, data));

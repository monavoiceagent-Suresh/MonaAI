// The Super Admin reads and sets what a tenant's admins and users can do (requireSuperAdmin); a member only
// ever reads their own result (requireAuth).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

import { requireAuth, requireSuperAdmin } from "@/lib/auth.server";
import { db } from "@/lib/db.server";
import {
  permissionKeys,
  resolveRolePermissions,
  type PermissionKey,
  type RolePermissions,
} from "@/lib/role-permissions";
import { permissionsOf } from "@/lib/role-permissions.server";

const permissionsSchema = z.object(
  Object.fromEntries(permissionKeys.map((k) => [k, z.boolean()])) as Record<
    PermissionKey,
    z.ZodBoolean
  >,
);
const setSchema = z.object({
  clientId: z.string().uuid(),
  permissions: z.object({ admin: permissionsSchema, user: permissionsSchema }),
});
export type SetRolePermissionsInput = z.infer<typeof setSchema>;

export async function getRolePermissionsFor(
  database: PrismaClient,
  clientId: string,
): Promise<RolePermissions> {
  const client = await database.client.findUnique({
    where: { id: clientId },
    select: { rolePermissions: true },
  });
  if (!client) throw new Error("Tenant not found.");
  return resolveRolePermissions(client.rolePermissions);
}

export async function setRolePermissionsFor(
  database: PrismaClient,
  superAdminUserId: string,
  input: SetRolePermissionsInput,
): Promise<RolePermissions> {
  // Normalised first, so nothing is stored as on while the permission it needs is off.
  const permissions = resolveRolePermissions(input.permissions);
  const { count } = await database.client.updateMany({
    where: { id: input.clientId },
    data: { rolePermissions: permissions },
  });
  if (count === 0) throw new Error("Tenant not found.");
  const off = (role: keyof RolePermissions) =>
    permissionKeys.filter((k) => !permissions[role][k]).join(",") || "none";
  console.log(
    `[super-admin] role permissions: client=${input.clientId} by=${superAdminUserId} ` +
      `admin_off=${off("admin")} user_off=${off("user")}`,
  );
  return permissions;
}

export const getRolePermissions = createServerFn({ method: "GET" })
  .middleware([requireSuperAdmin])
  .validator(z.object({ clientId: z.string().uuid() }))
  .handler(({ data }) => getRolePermissionsFor(db, data.clientId));

export const setRolePermissions = createServerFn({ method: "POST" })
  .middleware([requireSuperAdmin])
  .validator(setSchema)
  .handler(({ context, data }) => setRolePermissionsFor(db, context.userId, data));

/** For hiding what the caller can't use; the server refuses it regardless (assertPermission). */
export const getMyPermissions = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(({ context }) => permissionsOf(db, context.userId));

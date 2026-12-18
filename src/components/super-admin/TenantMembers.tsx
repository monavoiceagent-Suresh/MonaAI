import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Mail, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resendInvitation, type InvitationDispatch } from "@/lib/invitations.functions";
import {
  addTenantMember,
  listTenantMembers,
  removeTenantMember,
  type MemberRole,
  type TenantMember,
} from "@/lib/super-admin-members.functions";

const roleLabel = (role: string) => (role === "viewer" ? "User (view only)" : "Admin");

export function TenantMembers({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient();
  const key = ["super-admin-members", tenantId];
  const members = useQuery({
    queryKey: key,
    queryFn: () => listTenantMembers({ data: { clientId: tenantId } }),
  });
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("viewer");
  const [busy, setBusy] = useState(false);
  // Shown only when the email couldn't be sent, so the link can be shared by hand.
  const [link, setLink] = useState("");

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: key });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save that change.");
    } finally {
      setBusy(false);
    }
  };

  const delivered = (invitation: InvitationDispatch, to: string) => {
    setLink(invitation.emailSent ? "" : invitation.activationUrl);
    if (invitation.emailSent) toast.success(`Invitation sent to ${to}.`);
    else toast.error("The email wasn't sent. Copy the activation link and share it yourself.");
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const result = await addTenantMember({
        data: { clientId: tenantId, fullName: fullName.trim(), email: email.trim(), role },
      });
      if (!result.ok) {
        toast.error(result.reason);
        return;
      }
      delivered(result.invitation, email.trim());
      setFullName("");
      setEmail("");
    });
  };

  const resend = (member: TenantMember) =>
    run(async () => {
      const result = await resendInvitation({
        data: { clientId: tenantId, userId: member.userId },
      });
      if (!result.ok) toast.error(result.reason);
      else delivered(result.invitation, member.email);
    });

  const remove = (member: TenantMember) => {
    if (!window.confirm(`Remove ${member.email} from this organisation?`)) return;
    void run(async () => {
      const result = await removeTenantMember({
        data: { clientId: tenantId, userId: member.userId },
      });
      if (!result.ok) toast.error(result.reason);
      else toast.success("User removed.");
    });
  };

  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <h2 className="font-semibold text-foreground">Admins and users</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Admins can make changes. Users can only view.
      </p>

      {members.isError ? (
        <p className="mt-4 text-sm text-destructive">Couldn't load the users.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {(members.data ?? []).map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">{m.fullName || m.email}</p>
                <p className="truncate text-muted-foreground">{m.email}</p>
              </div>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs">{roleLabel(m.role)}</span>
              {!m.activated && (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void resend(m)}>
                  <Mail /> Resend invite
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${m.email}`}
                disabled={busy}
                onClick={() => remove(m)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {link && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 break-all text-muted-foreground">{link}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void navigator.clipboard.writeText(link).then(() => toast.success("Link copied."))
            }
          >
            <Copy /> Copy link
          </Button>
        </div>
      )}

      <form onSubmit={add} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
        <Input
          aria-label="Full name"
          placeholder="Full name"
          required
          maxLength={100}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <Input
          aria-label="Email"
          placeholder="Email (their sign-in ID)"
          type="email"
          required
          maxLength={255}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <select
          aria-label="Role"
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
          value={role}
          onChange={(e) => setRole(e.target.value as MemberRole)}
        >
          <option value="viewer">User (view only)</option>
          <option value="owner">Admin</option>
        </select>
        <Button type="submit" disabled={busy}>
          <UserPlus /> Add
        </Button>
      </form>
    </section>
  );
}

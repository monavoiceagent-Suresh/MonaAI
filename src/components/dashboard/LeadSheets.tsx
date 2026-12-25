import { useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, Plus, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePermissions } from "@/lib/use-permissions";
import { deleteLeadSheet, importLeads } from "@/lib/leads.functions";
import type { Lead } from "@/lib/campaigns";

export interface LeadSheetSummary {
  id: string;
  fileName: string;
  createdAt: Date;
}

/** A sheet on screen; id null stands for the contacts that belong to no sheet. */
interface Entry {
  id: string | null;
  name: string;
  detail: string;
  count: number;
}

const emptyContact = { name: "", phone: "" };
const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export function LeadSheets({
  campaignId,
  active,
  sheets,
  leads,
  selected,
  onSelect,
  onChanged,
}: {
  campaignId: string;
  /** The campaign is dialling: contacts can't be deleted, and new ones wait for a restart. */
  active: boolean;
  sheets: LeadSheetSummary[];
  leads: Lead[];
  selected: string | null | undefined;
  onSelect: (sheetId: string | null | undefined) => void;
  onChanged: () => void;
}) {
  const can = usePermissions();
  const [adding, setAdding] = useState<Entry | null>(null);
  const [contacts, setContacts] = useState([emptyContact]);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);

  const countOf = (id: string | null) => leads.filter((l) => (l.sheetId ?? null) === id).length;
  const loose = countOf(null);
  const entries: Entry[] = [
    ...sheets.map((s) => ({
      id: s.id,
      name: s.fileName,
      detail: `Uploaded ${new Date(s.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`,
      count: countOf(s.id),
    })),
    ...(loose
      ? [
          {
            id: null,
            name: "Contacts without a sheet",
            detail: "Added by hand, or uploaded before sheets were recorded",
            count: loose,
          },
        ]
      : []),
  ];

  const openAdd = (entry: Entry) => {
    setContacts([emptyContact]);
    setError("");
    setAdding(entry);
  };
  const change = (index: number, patch: Partial<typeof emptyContact>) =>
    setContacts((all) => all.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  const save = async () => {
    if (!adding) return;
    const rows = contacts
      .map((c) => ({ name: c.name.trim(), phone: c.phone.replace(/[\s()-]/g, "") }))
      .filter((c) => c.name || c.phone);
    if (!rows.length) return setError("Enter at least one phone number.");
    const invalid = rows.find((c) => !/^\+?\d{7,15}$/.test(c.phone));
    if (invalid)
      return setError(`"${invalid.phone || invalid.name}" needs a phone number of 7 to 15 digits.`);
    setBusy(true);
    try {
      const result = await importLeads({
        data: { campaignId, rows, ...(adding.id ? { sheetId: adding.id } : {}) },
      });
      const duplicates = result.submitted - result.imported;
      toast.success(
        `${result.imported} contacts added.${duplicates ? ` ${duplicates} already in this campaign.` : ""}`,
      );
      setAdding(null);
      onChanged();
    } catch (err) {
      setError(messageOf(err, "Couldn't add the contacts."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      const result = await deleteLeadSheet({ data: { campaignId, sheetId: deleting.id } });
      toast.success(`${result.deleted} contacts deleted.`);
      if (selected === deleting.id) onSelect(undefined);
      onChanged();
    } catch (err) {
      toast.error(messageOf(err, "Couldn't delete the sheet."));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  return (
    <section aria-label="Uploaded sheets" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Uploaded sheets</h2>
        {can["campaigns.leads"] && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => openAdd({ id: null, name: "this campaign", detail: "", count: 0 })}
          >
            <UserPlus />
            Add contacts
          </Button>
        )}
      </div>
      {entries.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {entries.map((entry) => (
            <li
              key={entry.id ?? "none"}
              className={`flex flex-wrap items-center gap-3 px-4 py-3 ${selected === entry.id ? "bg-primary/5" : ""}`}
            >
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="break-all text-sm font-medium">{entry.name}</p>
                <p className="text-xs text-muted-foreground">
                  {entry.count} contacts · {entry.detail}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={selected === entry.id}
                  onClick={() => onSelect(selected === entry.id ? undefined : entry.id)}
                >
                  {selected === entry.id ? "Show all" : "View"}
                </Button>
                {can["campaigns.leads"] && (
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`Add contacts to ${entry.name}`}
                    onClick={() => openAdd(entry)}
                  >
                    <Plus />
                  </Button>
                )}
                {can["campaigns.manage"] && (
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`Delete ${entry.name}`}
                    disabled={active}
                    onClick={() => setDeleting(entry)}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No sheets uploaded yet.</p>
      )}
      {active && entries.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Pause the campaign to delete a sheet. Contacts added now are called after you pause and
          resume.
        </p>
      )}

      <Dialog open={adding !== null} onOpenChange={(open) => !open && !busy && setAdding(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add contacts</DialogTitle>
            <DialogDescription>Add a few contacts to {adding?.name}.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {contacts.map((contact, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  aria-label={`Contact ${i + 1} name`}
                  placeholder="Name (optional)"
                  maxLength={100}
                  value={contact.name}
                  onChange={(e) => change(i, { name: e.target.value })}
                />
                <Input
                  aria-label={`Contact ${i + 1} phone number`}
                  placeholder="Phone number"
                  inputMode="tel"
                  value={contact.phone}
                  onChange={(e) => change(i, { phone: e.target.value })}
                />
              </div>
            ))}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setContacts((all) => [...all, emptyContact])}
              >
                <Plus />
                Another contact
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Adding…" : "Add to campaign"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && !busy && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes its {deleting?.count} contacts from the campaign and can’t be undone.
              Past calls stay in your call history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void remove();
              }}
            >
              {busy ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

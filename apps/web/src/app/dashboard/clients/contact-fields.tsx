import type { Contact } from "@obd/application";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";

/** The inputs shared by "add contact" and "edit contact". */
export function ContactFields({
  contact,
  fixedKind,
}: {
  contact?: Contact;
  /** On the Clients or Suppliers page the kind is known: no Type choice (sent as a hidden field). */
  fixedKind?: "client" | "supplier";
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          name="name"
          defaultValue={contact?.name}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      {!fixedKind && (
        <div className="grid gap-2">
          <Label htmlFor="kind">Type</Label>
          <select
            id="kind"
            name="kind"
            defaultValue={contact?.kind ?? "client"}
            className={selectClass}
          >
            <option value="client">Client</option>
            <option value="supplier">Supplier</option>
          </select>
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="email">Email (optional)</Label>
        <Input id="email" name="email" type="email" defaultValue={contact?.email ?? ""} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="phone">Phone (optional)</Label>
        <Input id="phone" name="phone" defaultValue={contact?.phone ?? ""} maxLength={40} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="address">Address (optional)</Label>
        <Input id="address" name="address" defaultValue={contact?.address ?? ""} maxLength={300} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="tin">TIN (optional)</Label>
        <Input
          id="tin"
          name="tin"
          inputMode="numeric"
          placeholder="9 digits"
          defaultValue={contact?.tin ?? ""}
          maxLength={11}
        />
        <p className="text-xs text-muted-foreground">
          Printed on Sri Lanka tax invoices when the client is VAT registered.
        </p>
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="notes">Notes (optional)</Label>
        <textarea
          id="notes"
          name="notes"
          rows={2}
          defaultValue={contact?.notes ?? ""}
          maxLength={2000}
          className={fieldClass}
        />
      </div>
    </div>
  );
}

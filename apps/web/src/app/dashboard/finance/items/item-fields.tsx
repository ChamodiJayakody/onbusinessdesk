import type { Item } from "@obd/application";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";

/** The fields of a product or service (new and edit). */
export function ItemFields({ item, currency }: { item?: Item; currency: string }) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
        <div className="grid gap-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            name="name"
            required
            maxLength={120}
            defaultValue={item?.name}
            placeholder="e.g. Logo design"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="kind">Type</Label>
          <select
            id="kind"
            name="kind"
            defaultValue={item?.kind ?? "service"}
            className={selectClass}
          >
            <option value="service">Service</option>
            <option value="product">Product</option>
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="unitPrice">Price ({currency})</Label>
          <Input
            id="unitPrice"
            name="unitPrice"
            inputMode="decimal"
            required
            defaultValue={item?.unitPrice}
            placeholder="0.00"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="unit">Per (optional)</Label>
          <Input
            id="unit"
            name="unit"
            maxLength={30}
            defaultValue={item?.unit ?? ""}
            placeholder="hour, page, item…"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="taxRate">Tax %</Label>
          <Input
            id="taxRate"
            name="taxRate"
            inputMode="decimal"
            list="item-tax-rates"
            defaultValue={item && item.taxRate !== "0" ? item.taxRate : ""}
            placeholder="0"
          />
          <datalist id="item-tax-rates">
            <option value="18">VAT 18 %</option>
            <option value="0">No tax</option>
          </datalist>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="description">Notes (optional, only you see these)</Label>
        <textarea
          id="description"
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={item?.description ?? ""}
          className={`${fieldClass} py-2`}
        />
      </div>
    </div>
  );
}

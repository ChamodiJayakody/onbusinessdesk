"use client";

import { useState } from "react";
import { setItemImageAction } from "@/app/dashboard/finance/items/actions";
import { LogoCropper } from "@/components/setup/logo-cropper";
import { Button } from "@/components/ui/button";

/** Choose and crop a product's picture (shown on the sales counter and the price list). */
export function ItemImageForm({ itemId, current }: { itemId: string; current: string | null }) {
  const [png, setPng] = useState("");
  return (
    <div className="grid gap-3">
      {current && !png && (
        // eslint-disable-next-line @next/next/no-img-element -- the current private picture
        <img src={current} alt="" className="size-24 rounded-xl border object-cover" />
      )}
      <LogoCropper value={png} onChange={setPng} />
      <div className="flex flex-wrap gap-2">
        <form action={setItemImageAction}>
          <input type="hidden" name="id" value={itemId} />
          <input type="hidden" name="imagePng" value={png} />
          <Button type="submit" size="sm" disabled={!png}>
            Save picture
          </Button>
        </form>
        {current && (
          <form action={setItemImageAction}>
            <input type="hidden" name="id" value={itemId} />
            <input type="hidden" name="imagePng" value="" />
            <Button type="submit" size="sm" variant="outline">
              Remove picture
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

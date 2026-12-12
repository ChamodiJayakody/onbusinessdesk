"use client";

import { useState } from "react";
import { setContactLogoAction } from "@/app/dashboard/clients/actions";
import { LogoCropper } from "@/components/setup/logo-cropper";
import { Button } from "@/components/ui/button";

/** Choose, crop and save a client's logo (256 × 256, like the business logo). */
export function ClientLogoForm({ contactId, hasLogo }: { contactId: string; hasLogo: boolean }) {
  const [logo, setLogo] = useState("");
  return (
    <div className="grid gap-3">
      <LogoCropper value={logo} onChange={setLogo} />
      <div className="flex flex-wrap gap-2">
        <form action={setContactLogoAction}>
          <input type="hidden" name="id" value={contactId} />
          <input type="hidden" name="logoPng" value={logo} />
          <Button type="submit" size="sm" disabled={!logo}>
            Save logo
          </Button>
        </form>
        {hasLogo && (
          <form action={setContactLogoAction}>
            <input type="hidden" name="id" value={contactId} />
            <input type="hidden" name="logoPng" value="" />
            <Button type="submit" size="sm" variant="outline">
              Remove logo
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

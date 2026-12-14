"use client";

import { useState } from "react";
import { LogoCropper } from "@/components/setup/logo-cropper";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { setMemberPhotoAction } from "./actions";

/** Choose, crop and save the photo this business shows for a teammate (256 × 256). */
export function MemberPhotoForm({
  userId,
  name,
  ownPhoto,
  businessPhoto,
}: {
  userId: string;
  name: string;
  ownPhoto: boolean;
  businessPhoto: boolean;
}) {
  const [photo, setPhoto] = useState("");
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={name} src={photo || undefined} userId={userId} className="size-16 text-lg" />
        <p className="text-sm text-muted-foreground">
          {ownPhoto
            ? `${name} has added their own photo, so it is shown instead of one you add here. Yours shows again if they remove theirs.`
            : `Shown beside ${name} everywhere in this business until they add a photo of their own.`}
        </p>
      </div>
      <LogoCropper value={photo} onChange={setPhoto} />
      <div className="flex flex-wrap gap-2">
        <form action={setMemberPhotoAction}>
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="photoPng" value={photo} />
          <Button type="submit" size="sm" disabled={!photo}>
            Save photo
          </Button>
        </form>
        {businessPhoto && (
          <form action={setMemberPhotoAction}>
            <input type="hidden" name="userId" value={userId} />
            <input type="hidden" name="photoPng" value="" />
            <Button type="submit" size="sm" variant="outline">
              Remove the photo you added
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { LogoCropper } from "@/components/setup/logo-cropper";
import { Button } from "@/components/ui/button";
import { setAvatarAction } from "@/app/dashboard/profile/actions";
import { Avatar } from "./avatar";

/** Choose, crop and save a profile photo (always 256 × 256, like business logos). */
export function AvatarForm({ name, current }: { name: string; current: string | null }) {
  const [photo, setPhoto] = useState("");
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={name} src={photo || current} className="size-16 text-lg" />
        <p className="text-sm text-muted-foreground">
          Shown on your profile button and to your team. Choose a picture, then drag and zoom to fit
          the circle.
        </p>
      </div>
      <LogoCropper value={photo} onChange={setPhoto} />
      <div className="flex flex-wrap gap-2">
        <form action={setAvatarAction}>
          <input type="hidden" name="avatarPng" value={photo} />
          <Button type="submit" size="sm" disabled={!photo}>
            Save photo
          </Button>
        </form>
        {current && (
          <form action={setAvatarAction}>
            <input type="hidden" name="avatarPng" value="" />
            <Button type="submit" size="sm" variant="outline">
              Remove photo
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

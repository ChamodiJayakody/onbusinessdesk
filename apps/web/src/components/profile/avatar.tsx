"use client";

import { createContext, useContext } from "react";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** userId → photo version, for everyone in this business who has a photo (dashboard layout). */
const TeamPhotos = createContext<Record<string, string>>({});

export function TeamPhotosProvider({
  versions,
  children,
}: {
  versions: Record<string, string>;
  children: React.ReactNode;
}) {
  return <TeamPhotos.Provider value={versions}>{children}</TeamPhotos.Provider>;
}

/** A teammate's photo URL, or null when they have none. */
export function useTeamPhoto(userId: string | null | undefined): string | null {
  const versions = useContext(TeamPhotos);
  const v = userId ? versions[userId] : undefined;
  return v ? `/api/avatar/${userId}?v=${v}` : null;
}

/**
 * A round profile picture, or the person's initials when they have no photo.
 * Pass `userId` for a teammate (their photo is looked up), or `src` for a picture you already have.
 */
export function Avatar({
  name,
  src,
  userId,
  className,
}: {
  name: string;
  src?: string | null;
  userId?: string | null;
  className?: string;
}) {
  const teamPhoto = useTeamPhoto(userId);
  const photo = src ?? teamPhoto;
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a small private photo with a versioned URL
      <img
        src={photo}
        alt=""
        className={cn("size-10 shrink-0 rounded-full bg-white object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** A round profile picture, or the person's initials when they have no photo. */
export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  src: string | null;
  className?: string;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a small private photo with a versioned URL
      <img
        src={src}
        alt=""
        className={cn("size-10 rounded-full bg-white object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-white",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

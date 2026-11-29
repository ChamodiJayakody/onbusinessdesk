export function FormError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
      {message}
    </p>
  );
}

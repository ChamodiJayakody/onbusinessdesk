import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { reversePaymentAction } from "../invoices/actions";

/** A small inline form: reason + "Reverse". Opens from a <details> so it doesn't clutter the row. */
export function ReversePaymentForm({ paymentId, back }: { paymentId: string; back: string }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:underline">Reverse</summary>
      <form action={reversePaymentAction} className="mt-2 flex flex-wrap gap-2">
        <input type="hidden" name="paymentId" value={paymentId} />
        <input type="hidden" name="back" value={back} />
        <Input
          name="reason"
          placeholder="Reason, e.g. cheque bounced"
          required
          minLength={3}
          maxLength={300}
          className="h-8 w-56"
        />
        <Button size="sm" variant="destructive">
          Reverse payment
        </Button>
      </form>
    </details>
  );
}

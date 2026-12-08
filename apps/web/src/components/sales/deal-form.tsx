"use client";

import type { DealDetail } from "@obd/application";
import {
  DEAL_SOURCES,
  DEAL_STAGES,
  SOURCE_LABELS,
  STAGE_LABELS,
  type DealStage,
} from "@obd/domain";
import { useState } from "react";
import { createDealAction, updateDealAction } from "@/app/dashboard/sales/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Add or change a deal. "Who is it for" switches between an existing client and a new lead. */
export function DealForm({
  deal,
  clients,
  people,
  meId,
  currency,
  stage,
}: {
  deal?: DealDetail;
  clients: { id: string; name: string }[];
  people: { userId: string; name: string }[];
  meId: string;
  currency: string;
  /** For a new deal: the column it was added from. */
  stage?: DealStage;
}) {
  const [who, setWho] = useState<"client" | "lead">(
    deal ? (deal.contactId ? "client" : "lead") : clients.length ? "client" : "lead",
  );
  const [currentStage, setStage] = useState<DealStage>(deal?.stage ?? stage ?? "lead");

  return (
    <form action={deal ? updateDealAction : createDealAction} className="grid gap-5">
      {deal && <input type="hidden" name="id" value={deal.id} />}
      <div className="grid gap-2">
        <Label htmlFor="title">What&apos;s the deal?</Label>
        <Input
          id="title"
          name="title"
          required
          minLength={2}
          maxLength={200}
          defaultValue={deal?.title}
          placeholder="e.g. New website for Island Foods"
        />
      </div>

      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Who is it for?</legend>
        <div className="flex flex-wrap gap-2 text-sm">
          {(
            [
              ["client", "A client already in the app"],
              ["lead", "Someone new (a lead)"],
            ] as const
          ).map(([v, label]) => (
            <label
              key={v}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5",
                who === v && "border-primary bg-secondary font-semibold",
              )}
            >
              <input
                type="radio"
                name="who"
                value={v}
                checked={who === v}
                onChange={() => setWho(v)}
                className="accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
        {who === "client" ? (
          <select
            name="contactId"
            aria-label="Client"
            defaultValue={deal?.contactId ?? ""}
            required
            className={selectClass}
          >
            <option value="" disabled>
              Choose a client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="leadName" className="text-xs">
                Name or business
              </Label>
              <Input
                id="leadName"
                name="leadName"
                required
                maxLength={120}
                defaultValue={deal?.leadName ?? ""}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="leadEmail" className="text-xs">
                Email (optional)
              </Label>
              <Input
                id="leadEmail"
                name="leadEmail"
                type="email"
                maxLength={200}
                defaultValue={deal?.leadEmail ?? ""}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="leadPhone" className="text-xs">
                Phone (optional)
              </Label>
              <Input
                id="leadPhone"
                name="leadPhone"
                maxLength={40}
                defaultValue={deal?.leadPhone ?? ""}
              />
            </div>
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="value">Value ({currency})</Label>
          <Input
            id="value"
            name="value"
            inputMode="decimal"
            defaultValue={deal && deal.valueMinor !== "0" ? deal.value : ""}
            placeholder="e.g. 150,000"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="stage">Stage</Label>
          <select
            id="stage"
            name="stage"
            value={currentStage}
            onChange={(e) => setStage(e.target.value as DealStage)}
            className={selectClass}
          >
            {DEAL_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ownerId">Looked after by</Label>
          <select
            id="ownerId"
            name="ownerId"
            defaultValue={deal?.owner?.userId ?? meId}
            className={selectClass}
          >
            {people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
                {p.userId === meId ? " (you)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>
      {currentStage === "lost" && (
        <div className="grid gap-1.5">
          <Label htmlFor="lostReason">Why was it lost? (optional)</Label>
          <Input
            id="lostReason"
            name="lostReason"
            maxLength={300}
            defaultValue={deal?.lostReason ?? ""}
            placeholder="e.g. Went with a cheaper quote"
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="nextStep">Next step</Label>
          <Input
            id="nextStep"
            name="nextStep"
            maxLength={200}
            defaultValue={deal?.nextStep ?? ""}
            placeholder="e.g. Call to discuss the scope"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="followUpDate">Follow up on</Label>
          <Input
            id="followUpDate"
            name="followUpDate"
            type="date"
            defaultValue={deal?.followUpDate ?? ""}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="expectedCloseDate">Expected to close</Label>
          <Input
            id="expectedCloseDate"
            name="expectedCloseDate"
            type="date"
            defaultValue={deal?.expectedCloseDate ?? ""}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="source">Where it came from</Label>
          <select
            id="source"
            name="source"
            defaultValue={deal?.source ?? ""}
            className={selectClass}
          >
            <option value="">Not sure</option>
            {DEAL_SOURCES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="notes">Notes (optional)</Label>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            maxLength={4000}
            defaultValue={deal?.notes ?? ""}
            className={cn(fieldClass, "py-2")}
          />
        </div>
      </div>

      <div className="flex gap-2 border-t pt-4">
        <Button type="submit">{deal ? "Save changes" : "Add deal"}</Button>
      </div>
    </form>
  );
}

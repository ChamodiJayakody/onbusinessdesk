import { z } from "zod";
import { AppError } from "./errors";

/** Form fields arrive as "" when left empty. Treat "", null and undefined as "not given". */
const emptyToNull = (v: unknown) => (v === "" || v === undefined || v === null ? null : v);

export const optionalText = (max: number) =>
  z.preprocess(
    emptyToNull,
    z.string().trim().max(max, `Keep this under ${max} characters`).nullable(),
  );
export const optionalEmail = z.preprocess(
  emptyToNull,
  z.email("Enter a valid email address").nullable(),
);
export const optionalUuid = z.preprocess(emptyToNull, z.uuid("Choose a valid option").nullable());
export const optionalDate = z.preprocess(
  emptyToNull,
  z.iso.date("Enter a valid date").nullable(), // YYYY-MM-DD
);

/** Validates input and turns the first problem into a message that is safe to show. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid input");
  }
  return parsed.data;
}

export const isUuid = (v: string) => z.uuid().safeParse(v).success;

/** An expected business error with a message that is safe to show the user. */
export class AppError extends Error {
  constructor(
    readonly code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT",
    message: string,
  ) {
    super(message);
  }
}

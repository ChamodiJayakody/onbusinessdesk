import { Money } from "@obd/domain";

// Placeholder: in week 6 this becomes the outbox relay + pg-boss job runner + agent runs.
const heartbeat = () =>
  console.log(
    `[worker] alive ${new Date().toISOString()} · test ${Money.parse("1250.50", "LKR").toDecimalString()} LKR`,
  );

heartbeat();
const timer = setInterval(heartbeat, 30_000);

const shutdown = () => {
  clearInterval(timer);
  console.log("[worker] shutting down");
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

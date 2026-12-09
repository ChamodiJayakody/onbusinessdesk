import {
  Briefcase,
  CalendarDays,
  Check,
  FileText,
  Home,
  Landmark,
  ListChecks,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { HomeView } from "@/components/home/home-view";
import { cn } from "@/lib/utils";

/** The pictures on the landing page. They are drawn at 1280 × 720 and scaled down by the tour. */
export const SCENE_WIDTH = 1280;
export const SCENE_HEIGHT = 720;

type Point = [number, number];

/** A mouse pointer that moves start → click point → rest point, and a ripple where it clicks. */
function Cursor({ path, click }: { path: [Point, Point, Point]; click: Point }) {
  const [a, b, c] = path;
  return (
    <>
      <span
        aria-hidden
        className="tour-ripple absolute z-20 size-9 rounded-full bg-primary/40"
        style={{ left: click[0] - 18, top: click[1] - 18, ["--d" as string]: "2.3s" }}
      />
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="tour-cursor absolute top-0 left-0 z-30 size-8 drop-shadow-md"
        style={
          {
            "--x0": `${a[0]}px`,
            "--y0": `${a[1]}px`,
            "--x1": `${b[0]}px`,
            "--y1": `${b[1]}px`,
            "--x2": `${c[0]}px`,
            "--y2": `${c[1]}px`,
          } as React.CSSProperties
        }
      >
        <path
          d="M4 2l15 8.5-6.6 1.9L9.8 19.5z"
          fill="#12172f"
          stroke="#fff"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
}

const RAIL: { icon: LucideIcon; key: string }[] = [
  { icon: Home, key: "home" },
  { icon: ListChecks, key: "work" },
  { icon: Briefcase, key: "projects" },
  { icon: Landmark, key: "finance" },
  { icon: CalendarDays, key: "calendar" },
  { icon: Settings, key: "settings" },
];

/** The dark frame with the small icon rail, the same look as the real app. */
function TourShell({ active, children }: { active: string; children: React.ReactNode }) {
  return (
    <div className="relative flex h-[720px] w-[1280px] overflow-hidden bg-frame text-foreground">
      <div className="flex w-[84px] shrink-0 flex-col items-center gap-3 pt-4">
        <span className="bg-brand-gradient flex size-8 items-center justify-center rounded-md text-sm font-extrabold text-white">
          ob
        </span>
        <div className="mt-7 grid gap-3">
          {RAIL.map(({ icon: Icon, key }) => (
            <span
              key={key}
              className={cn(
                "flex size-12 items-center justify-center rounded-lg",
                key === active ? "bg-white text-primary" : "text-frame-foreground",
              )}
            >
              <Icon className="size-5" />
            </span>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[60px] items-center justify-between px-3 text-sm text-white">
          <span className="font-semibold">Lanka Traders</span>
          <span className="flex size-10 items-center justify-center rounded-full bg-primary text-xs font-bold">
            NP
          </span>
        </div>
        <div className="flex-1 overflow-hidden rounded-tl-xl bg-background p-6">{children}</div>
      </div>
    </div>
  );
}

// ---------- scene 1: the home page ----------

const task = (id: string, title: string, dueDate: string, projectName: string) => ({
  id,
  title,
  dueDate,
  projectId: "p",
  projectName,
  assigneeName: "Nimali Perera",
});
const project = (id: string, name: string, dueDate: string, done: number, total: number) => ({
  id,
  name,
  dueDate,
  clientName: "Island Foods",
  overdue: false,
  tasksTotal: total,
  tasksDone: done,
});

export function HomeScene() {
  return (
    <TourShell active="home">
      <HomeView
        s={{
          myName: "Nimali Perera",
          myTasks: {
            open: 6,
            overdue: 0,
            dueNow: 3,
            doneToday: 2,
            upcoming: [
              task("t1", "Send quotation to Island Foods", "2026-11-27", "Website revamp"),
              task("t2", "Review November expenses", "2026-11-28", "Bookkeeping"),
              task("t3", "Prepare the pilot demo", "2026-12-01", "Pilot launch"),
            ],
          },
          projects: {
            active: 4,
            dueSoon: [
              project("a", "Website revamp", "2026-12-05", 7, 12),
              project("b", "Pilot launch", "2026-12-15", 2, 9),
            ],
          },
          overdueTasks: { count: 0, items: [] },
          unassignedTasks: 2,
          clients: 8,
          team: { members: 3, seatsUsed: 3, seatLimit: 3 },
        }}
        finance={{
          currency: "LKR",
          month: "2026-11",
          paymentsIn: "185000.00",
          otherIncome: "12000.00",
          moneyIn: "197000.00",
          moneyOut: "84500.00",
          net: "112500.00",
          owed: "240000.00",
          overdue: "65000.00",
          overdueCount: 1,
          overdueInvoices: [],
          expensesByCategory: [],
          trend: [],
          projects: [],
        }}
        day={{
          day: "2026-11-27",
          now: "10:40",
          events: [
            {
              id: "e1",
              title: "Team stand-up",
              start: "09:30",
              end: "10:00",
              allDay: false,
              location: null,
            },
            {
              id: "e2",
              title: "Island Foods review",
              start: "11:00",
              end: "12:30",
              allDay: false,
              location: null,
            },
            {
              id: "e3",
              title: "Supplier call",
              start: "15:00",
              end: "15:45",
              allDay: false,
              location: null,
            },
          ],
        }}
        leave={{ offToday: [{ userId: "k", name: "Kasun Silva" }], toApprove: 1 }}
        roleKey="owner"
        actionsAllowed={["invoice", "project", "expense", "client"]}
        today="2026-11-27"
        hello="Good morning"
      />
      <Cursor
        path={[
          [520, 430],
          [801, 114],
          [640, 300],
        ]}
        click={[803, 118]}
      />
    </TourShell>
  );
}

// ---------- scene 2: an invoice gets paid ----------

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={cn("rounded-md px-2.5 py-1 text-xs font-bold", className)}>{children}</span>
  );
}

export function InvoiceScene() {
  return (
    <TourShell active="finance">
      <div className="mx-auto grid max-w-[1000px] gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md bg-secondary text-primary">
            <FileText className="size-5" />
          </span>
          <div>
            <p className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              Invoice
            </p>
            <h2 className="text-[22px] leading-tight font-extrabold">INV-0007</h2>
          </div>
          <div className="relative ml-3 h-7 w-24">
            <Badge className="tour-hide absolute left-0 bg-[#fff3dc] text-[#9a5b00] [--d:2.6s]">
              Issued
            </Badge>
            <Badge
              className="tour-pop absolute left-0 bg-[#e3f7ec] text-[#13703f] [--d:2.6s]"
              // appears right after the payment is recorded
            >
              Paid
            </Badge>
          </div>
          <span
            className="ml-auto rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white"
            id="record-payment"
          >
            Record payment
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4">
          {[
            ["Client", "Island Foods"],
            ["Issued", "27 Nov 2026"],
            ["Due", "11 Dec 2026"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">{k}</p>
              <p className="mt-1 font-bold">{v}</p>
            </div>
          ))}
        </div>

        <div className="rounded-lg border bg-card">
          <div className="grid grid-cols-[1fr_90px_130px_130px] gap-3 border-b px-4 py-2.5 text-xs font-semibold text-muted-foreground">
            <span>Item</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Price</span>
            <span className="text-right">Amount</span>
          </div>
          {[
            ["Website design", "1", "60,000.00", "60,000.00"],
            ["Hosting setup", "5", "5,000.00", "25,000.00"],
          ].map(([a, b, c, d]) => (
            <div key={a} className="grid grid-cols-[1fr_90px_130px_130px] gap-3 px-4 py-3 text-sm">
              <span>{a}</span>
              <span className="text-right">{b}</span>
              <span className="text-right tabular-nums">{c}</span>
              <span className="text-right tabular-nums">{d}</span>
            </div>
          ))}
          <div className="flex items-center justify-between border-t px-4 py-3">
            <span className="font-bold">Total</span>
            <span className="text-lg font-extrabold tabular-nums">LKR 85,000.00</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Still owed</p>
            <div className="relative mt-1 h-8">
              <p className="tour-hide absolute text-xl font-extrabold tabular-nums [--d:2.6s]">
                LKR 85,000.00
              </p>
              <p className="tour-pop absolute text-xl font-extrabold text-[#13703f] tabular-nums [--d:2.6s]">
                LKR 0.00
              </p>
            </div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Payments</p>
            <div className="tour-pop mt-1 flex items-center gap-2 text-sm font-semibold [--d:2.8s]">
              <span className="flex size-5 items-center justify-center rounded-full bg-[#e3f7ec] text-[#13703f]">
                <Check className="size-3" />
              </span>
              LKR 85,000.00 · Bank transfer · today
            </div>
          </div>
        </div>
      </div>
      <Cursor
        path={[
          [420, 420],
          [1100, 100],
          [760, 330],
        ]}
        click={[1106, 106]}
      />
    </TourShell>
  );
}

// ---------- scene 3: the calendar ----------

type Chip = { day: number; label: string; className: string; delay?: string };

const CHIPS: Chip[] = [
  { day: 3, label: "Team stand-up", className: "bg-[#e6ecf4] text-[#1e3a5f]" },
  { day: 11, label: "INV-0006 due", className: "bg-[#fff3dc] text-[#9a5b00]" },
  { day: 19, label: "Review expenses", className: "bg-[#e6ecf4] text-[#1e3a5f]" },
  { day: 27, label: "Pilot demo", className: "bg-[#e9ecf1] text-[#475569]" },
  { day: 30, label: "INV-0007 due", className: "bg-[#fff3dc] text-[#9a5b00]" },
  { day: 24, label: "Client call 3 pm", className: "bg-[#e3f7ec] text-[#13703f]", delay: "2.6s" },
];

export function CalendarScene() {
  // November 2026 starts on a Sunday: rows of 7 days, Sunday first.
  const cells = Array.from({ length: 35 }, (_, i) => {
    const n = i + 1;
    return n <= 30 ? { day: n, other: false } : { day: n - 30, other: true };
  });
  return (
    <TourShell active="calendar">
      <div className="mx-auto grid max-w-[1100px] gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-[22px] font-extrabold">November 2026</h2>
          <span className="rounded-md border bg-card px-3 py-1.5 text-sm font-semibold">Today</span>
          <div className="ml-auto flex rounded-md border bg-card p-0.5 text-sm font-semibold">
            {["Day", "Week", "Month"].map((v) => (
              <span
                key={v}
                className={cn(
                  "rounded px-3 py-1",
                  v === "Month" ? "bg-primary text-white" : "text-muted-foreground",
                )}
              >
                {v}
              </span>
            ))}
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="grid grid-cols-7 border-b text-center text-xs font-bold text-muted-foreground">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <span key={d} className="py-2">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((c, i) => {
              const chip = CHIPS.filter((x) => !c.other && x.day === c.day);
              return (
                <div
                  key={i}
                  className="h-[92px] border-r border-b p-1.5 text-xs last:border-r-0 [&:nth-child(7n)]:border-r-0"
                >
                  <span
                    className={cn(
                      "inline-flex size-6 items-center justify-center rounded-full font-semibold",
                      c.other && "text-muted-foreground/50",
                      !c.other && c.day === 27 && "bg-primary text-white",
                    )}
                  >
                    {c.day}
                  </span>
                  <div className="mt-1 grid gap-1">
                    {chip.map((x) => (
                      <span
                        key={x.label}
                        className={cn(
                          "truncate rounded px-1.5 py-0.5 font-semibold",
                          x.className,
                          x.delay && "tour-pop",
                        )}
                        style={x.delay ? ({ "--d": x.delay } as React.CSSProperties) : undefined}
                      >
                        {x.label}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <Cursor
        path={[
          [900, 600],
          [518, 466],
          [660, 580],
        ]}
        click={[522, 470]}
      />
    </TourShell>
  );
}

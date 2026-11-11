import { Money } from "@obd/domain";

export default function Home() {
  const total = Money.parse("1250.50", "LKR").plus(Money.parse("0.50", "LKR"));
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">onbusinessdesk</h1>
      <p className="mt-2 text-sm text-gray-600">
        Monorepo is wired: the web app imports the domain package.
      </p>
      <p className="mt-4 font-mono">Test total: {total.toDecimalString()} LKR</p>
    </main>
  );
}

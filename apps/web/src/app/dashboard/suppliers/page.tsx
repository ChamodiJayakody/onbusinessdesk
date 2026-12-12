import { ContactsPage } from "@/components/clients/contacts-page";

/** Suppliers: the businesses you buy from, kept apart from clients. */
export default function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; tab?: string; q?: string; view?: string }>;
}) {
  return <ContactsPage kind="supplier" searchParams={searchParams} />;
}

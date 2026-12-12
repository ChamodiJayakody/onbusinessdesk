import { ContactsPage } from "@/components/clients/contacts-page";

export default function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; tab?: string; q?: string; view?: string }>;
}) {
  return <ContactsPage kind="client" searchParams={searchParams} />;
}

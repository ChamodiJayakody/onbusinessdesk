import { ChatScreen } from "@/components/chat/chat-screen";

/** One conversation: "general", "p-<project id>" or "dm-<person id>". */
export default async function ChatConversationPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  return <ChatScreen chatKey={key} listOnPhones={false} />;
}

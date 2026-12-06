import { ChatScreen } from "@/components/chat/chat-screen";

/** Chat: on computers the General room is open; on phones the list of conversations shows. */
export default function ChatPage() {
  return <ChatScreen chatKey="general" listOnPhones />;
}

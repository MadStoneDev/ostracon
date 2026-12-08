import React from "react";

export const metadata = {
  title: "Conversation",
  description: "View conversation",
};

export default function ConversationLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="flex min-h-0 flex-1 flex-col">{children}</div>;
}

import { IconMessages } from "@tabler/icons-react";

/**
 * /messages: on phone the layout shows the inbox and hides this; on desktop
 * it's the right pane before a conversation is open. New message is the
 * rail's main button.
 */
export default function MessagesIndex() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <IconMessages size={40} className="text-pencil" aria-hidden="true" />
      <h2 className="font-reading text-h2 font-medium">Your messages</h2>
      <p className="max-w-xs text-ui text-pencil">
        Pick a conversation on the left, or start one with New message.
      </p>
    </div>
  );
}

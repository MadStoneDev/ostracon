/**
 * The app shell on phones (DESIGN.md Layout): the heading the TopBar shows
 * for each page, and the pages that open full screen like a modal (Write,
 * New message) with no TopBar or bottom nav. Import-free for `node --test`.
 */

const SETTINGS_TITLES: Record<string, string> = {
  accounts: "Signed-in accounts",
  content: "Blocked & muted tags",
  "muted-words": "Muted words",
  notifications: "Notifications",
  people: "Blocked & muted people",
  profile: "Display name & profile",
  security: "Security",
  subscription: "Ostracon+",
};

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The page heading in the TopBar: Feed, Connect, Notifications, Messages… */
export function pageTitleFor(path: string | null | undefined): string {
  const parts = (path ?? "").split("?")[0].split("/").filter(Boolean);
  const [first, second] = parts;
  switch (first) {
    case "explore":
      return "Feed";
    case "connect":
      return second ? "Community" : "Connect";
    case "notifications":
      return "Notifications";
    case "messages":
      return "Messages";
    case "search":
      return "Search";
    case "settings":
      return (second && SETTINGS_TITLES[second]) || "Settings";
    case "profile":
      if (second === "saved") return "Saved";
      if (second === "edit") return "Edit profile";
      if (second === "analytics") return "Your analytics";
      return parts[2] === "followers" ? "Followers" : parts[2] === "following" ? "Following" : "Profile";
    case "post":
      return "Post";
    case "comment":
      return "Comment";
    case "story":
      return second === "new" ? "New story" : "Story";
    case "tag":
      return second ? `#${safeDecode(second)}` : "Tag";
    case "appeal":
      return "Appeals";
    case "admin":
      return "Admin";
    case "support":
      return "Help";
    default:
      return "Ostracon";
  }
}

/**
 * Pages that open full screen, like a modal (Write.dc.html,
 * NewMessage.dc.html, Conversation.dc.html): on phones the TopBar and bottom nav step aside and
 * the page's own header (X, title, send) sits at the very top.
 */
export function isFullScreenPage(path: string | null | undefined): boolean {
  const p = (path ?? "").split("?")[0].replace(/\/+$/, "");
  // A conversation (/messages/:id) too, like the app's: its own header and
  // message box; and a group's Add people (/messages/:id/add).
  return (
    p === "/post/new" ||
    /^\/messages\/[^/]+(\/add)?$/.test(p) ||
    /^\/post\/[^/]+\/edit$/.test(p)
  );
}

/**
 * Pages whose top bar has Back in place of the logo, then the page title
 * (the board decision in DESIGN.md: the post page, as in the app).
 */
export function hasBackButton(path: string | null | undefined): boolean {
  const p = (path ?? "").split("?")[0].replace(/\/+$/, "");
  return /^\/post\/[^/]+$/.test(p) && p !== "/post/new";
}

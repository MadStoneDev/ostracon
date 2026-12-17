/**
 * Web paths (notificationHref, push payload URLs, shared links) to app
 * routes. Anything the app doesn't have opens on the website. Pure.
 */

export type Destination = { kind: "app"; href: string } | { kind: "web"; path: string };

const UUID = "[0-9a-f-]{36}";

export function destinationFor(webPath: string | null | undefined): Destination {
  const raw = (webPath ?? "").trim();
  let path = raw;
  // Full URLs on our site: keep the path.
  const m = /^https?:\/\/[^/]+(\/.*)?$/i.exec(raw);
  if (m) path = m[1] ?? "/";
  if (!path.startsWith("/")) return { kind: "app", href: "/" };
  const [pathname, hash = ""] = path.split("#");
  const clean = pathname.split("?")[0].replace(/\/+$/, "") || "/";

  let r: RegExpExecArray | null;
  if ((r = new RegExp(`^/post/(${UUID})$`, "i").exec(clean))) {
    const comment = /^comment-(.+)$/.exec(hash)?.[1];
    return { kind: "app", href: comment ? `/post/${r[1]}?comment=${comment}` : `/post/${r[1]}` };
  }
  // Only a scheduled post moved back to drafts links here (F.31): open the draft.
  if ((r = new RegExp(`^/post/(${UUID})/edit$`, "i").exec(clean))) return { kind: "app", href: `/write?draft=${r[1]}` };
  if ((r = new RegExp(`^/messages/(${UUID})$`, "i").exec(clean))) return { kind: "app", href: `/messages/${r[1]}` };
  if ((r = new RegExp(`^/(?:story|stories)/(${UUID})(?:/(${UUID}))?$`, "i").exec(clean))) {
    return { kind: "app", href: r[2] ? `/story/${r[1]}/${r[2]}` : `/story/${r[1]}` };
  }
  if ((r = new RegExp(`^/story/(${UUID})/edit$`, "i").exec(clean))) return { kind: "app", href: `/story/${r[1]}/edit` };
  if (clean === "/profile/saved") return { kind: "app", href: "/saved" };
  // The web's own pages under /profile, before the username pattern.
  if (clean === "/profile/edit") return { kind: "app", href: "/settings/profile" };
  if (clean === "/profile/analytics") return { kind: "web", path: clean };
  if ((r = /^\/profile\/([A-Za-z0-9_]{1,30})$/.exec(clean))) return { kind: "app", href: `/profile/${r[1]}` };
  if ((r = /^\/profile\/([A-Za-z0-9_]{1,30})\/(followers|following)$/.exec(clean))) {
    return { kind: "app", href: `/profile/${r[1]}/followers?tab=${r[2]}` };
  }
  if ((r = /^\/profile\/([A-Za-z0-9_]{1,30})\/series\/([a-z0-9-]{1,100})$/.exec(clean))) {
    return { kind: "app", href: `/profile/${r[1]}/series/${r[2]}` };
  }
  if ((r = /^\/connect\/([A-Za-z0-9_-]{1,60})$/.exec(clean))) return { kind: "app", href: `/community/${r[1]}` };
  // A community's settings, moderation queue and analytics (F.28).
  if ((r = /^\/connect\/([A-Za-z0-9_-]{1,60})\/(settings|moderation|analytics)$/.exec(clean))) {
    const screen = { settings: "manage", moderation: "reports", analytics: "analytics" }[r[2] as "settings" | "moderation" | "analytics"];
    return { kind: "app", href: `/community/${r[1]}/${screen}` };
  }
  if ((r = new RegExp(`^/appeal/(flag|report)/(${UUID})$`, "i").exec(clean))) return { kind: "app", href: `/appeal/${r[1]}/${r[2]}` };
  // Pages the app has its own screens for (F.34 parity sweep).
  if ((r = /^\/tag\/([^/]{1,120})$/.exec(clean))) return { kind: "app", href: `/tag/${r[1]}` };
  if ((r = new RegExp(`^/post/(${UUID})/likes$`, "i").exec(clean))) return { kind: "app", href: `/post/${r[1]}` };
  switch (clean) {
    case "/":
    case "/explore":
      return { kind: "app", href: "/" };
    case "/connect":
      return { kind: "app", href: "/connect" };
    case "/appeal":
      return { kind: "app", href: "/appeal" };
    case "/messages":
      return { kind: "app", href: "/messages" };
    case "/notifications":
      return { kind: "app", href: "/notifications" };
    case "/search":
      return { kind: "app", href: "/search" };
    case "/settings":
      return { kind: "app", href: "/settings" };
    case "/settings/muted-words":
      return { kind: "app", href: "/settings/muted-words" };
    case "/settings/notifications":
    case "/settings/people":
    case "/settings/profile":
    case "/settings/security":
    case "/settings/accounts":
      return { kind: "app", href: clean };
    case "/settings/content":
      return { kind: "app", href: "/settings/tags" };
    case "/post/new":
      return { kind: "app", href: "/write" };
    case "/messages/new":
      return { kind: "app", href: "/messages/new" };
    case "/welcome":
      return { kind: "app", href: "/welcome" };
    case "/support":
    case "/support/contact":
      return { kind: "app", href: "/support" };
    case "/story/new":
      return { kind: "app", href: "/story/new" };
  }
  return { kind: "web", path: clean };
}

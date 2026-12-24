/**
 * Web paths (notificationHref, push payload URLs, shared links) to app
 * routes. Every path has a screen in the app (F.37); one it doesn't know
 * gets "unavailable". The single exception is Admin, the one web-only area
 * (G.2): staff get it on the website, everyone else "unavailable". Pure.
 */

export type Destination = { kind: "app"; href: string } | { kind: "web"; path: string };

/** The path of a link to our own site (`siteUrl`, or ostracon.app), or null for anyone else's. */
export function ownSitePath(href: string, siteUrl: string): string | null {
  const m = /^https?:\/\/([^/?#]+)([^]*)$/i.exec(href.trim());
  if (!m) return href.startsWith("/") && !href.startsWith("//") ? href : null;
  const site = /^https?:\/\/([^/?#]+)/i.exec(siteUrl)?.[1]?.toLowerCase();
  const host = m[1].toLowerCase().replace(/^www\./, "");
  if (host !== "ostracon.app" && host !== site?.replace(/^www\./, "")) return null;
  return m[2].startsWith("/") ? m[2] : `/${m[2]}`;
}

const UUID = "[0-9a-f-]{36}";

/** A page with no screen here (Admin, for anyone but staff): says so, with a way back. */
const UNAVAILABLE: Destination = { kind: "app", href: "/unavailable" };

export function destinationFor(webPath: string | null | undefined, viewer: { staff: boolean } = { staff: false }): Destination {
  const raw = (webPath ?? "").trim();
  let path = raw;
  // Full URLs on our site: keep the path.
  const m = /^https?:\/\/[^/]+(\/.*)?$/i.exec(raw);
  if (m) path = m[1] ?? "/";
  if (!path.startsWith("/")) return { kind: "app", href: "/" };
  const [pathname, hash = ""] = path.split("#");
  const clean = pathname.split("?")[0].replace(/\/+$/, "") || "/";

  // Staff report pushes and notifications (G.2). The website checks who's
  // asking again; this only decides where the link goes.
  if (/^\/admin(\/|$)/.test(clean)) return viewer.staff ? { kind: "web", path } : UNAVAILABLE;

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
  if ((r = new RegExp(`^/profile/saved/(${UUID})$`, "i").exec(clean))) return { kind: "app", href: `/collection/${r[1]}` };
  // Drafts and a profile's communities are pages, not profile tabs (F.39).
  if (clean === "/profile/drafts") return { kind: "app", href: "/drafts" };
  // The web's own pages under /profile, before the username pattern.
  if (clean === "/profile/edit") return { kind: "app", href: "/settings/profile" };
  if (clean === "/profile/analytics") {
    const story = new RegExp(`[?&]story=(${UUID})(?:&|$)`, "i").exec(pathname)?.[1];
    return { kind: "app", href: story ? `/story-stats?story=${story}` : "/story-stats" };
  }
  if ((r = /^\/profile\/([A-Za-z0-9_]{1,30})$/.exec(clean))) {
    // Old ?tab= links to tabs that are pages now.
    const tab = /[?&]tab=([a-z]+)/.exec(pathname)?.[1];
    if (tab === "communities") return { kind: "app", href: `/profile/${r[1]}/communities` };
    if (tab === "drafts") return { kind: "app", href: "/drafts" };
    return { kind: "app", href: `/profile/${r[1]}` };
  }
  if ((r = /^\/profile\/([A-Za-z0-9_]{1,30})\/communities$/.exec(clean))) return { kind: "app", href: `/profile/${r[1]}/communities` };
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
  if ((r = new RegExp(`^/appeal/(flag|report)/(${UUID})$`, "i").exec(clean))) return { kind: "app", href: `/appeals/${r[1]}/${r[2]}` };
  if (/^\/appeal(\/|$)/.test(clean)) return { kind: "app", href: "/appeals" };
  // Pages the app has its own screens for (F.34 parity sweep).
  if ((r = /^\/tag\/([^/]{1,120})$/.exec(clean))) return { kind: "app", href: `/tag/${r[1]}` };
  if ((r = new RegExp(`^/post/(${UUID})/likes$`, "i").exec(clean))) return { kind: "app", href: `/post/${r[1]}` };
  switch (clean) {
    case "/":
    case "/explore":
      return { kind: "app", href: "/" };
    case "/connect":
      return { kind: "app", href: "/connect" };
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
    case "/post/new": {
      // "Add part N" (F.39): the thread and part come along.
      const thread = /[?&]thread=([a-z0-9-]{1,200})(?:&|$)/.exec(pathname)?.[1];
      const part = /[?&]part=(\d{1,4})(?:&|$)/.exec(pathname)?.[1];
      return { kind: "app", href: thread ? `/write?thread=${thread}${part ? `&part=${part}` : ""}` : "/write" };
    }
    case "/messages/new":
      return { kind: "app", href: "/messages/new" };
    case "/welcome":
      return { kind: "app", href: "/welcome" };
    case "/support":
    case "/support/contact":
      return { kind: "app", href: "/support" };
    case "/terms-of-service":
      return { kind: "app", href: "/legal/terms" };
    case "/privacy-policy":
      return { kind: "app", href: "/legal/privacy" };
    case "/settings/subscription":
      return { kind: "app", href: "/settings/plus" };
    case "/profile":
      return { kind: "app", href: "/me" };
    case "/story/new":
      return { kind: "app", href: "/story/new" };
  }
  return UNAVAILABLE;
}

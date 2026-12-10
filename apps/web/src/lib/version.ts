import pkg from "../../package.json";

/**
 * The website's version (apps/web/package.json), shown at the foot of the
 * drawer and the account menu. Import it in server components only and pass
 * it down, so the package file stays out of the browser bundle.
 */
export const WEB_VERSION: string = pkg.version;

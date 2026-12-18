import { buildLabel } from "@ostracon/shared/build-label";
import pkg from "../../package.json";

/**
 * "Ostracon <version> · <commit>": the website's version
 * (apps/web/package.json) and the commit it was built from, shown at the foot
 * of the drawer, the account menu and Settings. Coolify gives the running
 * container SOURCE_COMMIT; BUILD_COMMIT is git's answer at build time
 * (next.config.ts), for anywhere else. Import it in server components only
 * and pass it down, so the package file stays out of the browser bundle.
 */
export const WEB_VERSION: string = buildLabel(pkg.version, process.env.SOURCE_COMMIT || process.env.BUILD_COMMIT);

// app.json, plus the commit this build is made from (extra.commit): the
// drawer and Settings show it (src/config.ts). It's worked out when the
// config is read, which a build does once and embeds. On EAS that's the
// commit the build was started from; anywhere else, this checkout's.
/* global __dirname */
const { execFileSync } = require("node:child_process");

function commit() {
  if (process.env.EAS_BUILD_GIT_COMMIT_HASH) return process.env.EAS_BUILD_GIT_COMMIT_HASH;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: __dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

module.exports = ({ config }) => ({ ...config, extra: { ...config.extra, commit: commit() } });

// Checks that every package the app imports (src, app.json plugins, the
// entry point) is in apps/mobile/package.json "dependencies", that the
// dependencies' required peers are installed, and that every native module
// (Expo module or React Native library) in package.json is one that
// autolinking (what `npx expo prebuild` and Gradle/CocoaPods use) links on
// Android and iOS. Lists the native modules it found.
//
// Run with: npm run check:native --workspace apps/mobile
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(path.join(app, "package.json"), "utf8"));
const deps = new Set(Object.keys(pkg.dependencies ?? {}));
const devDeps = new Set(Object.keys(pkg.devDependencies ?? {}));

/** "@scope/name/sub" → "@scope/name"; "name/sub" → "name". */
function packageName(spec) {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

function isBare(spec) {
  return !spec.startsWith(".") && !spec.startsWith("/") && !spec.startsWith("@/") && !spec.startsWith("node:") &&
    !builtinModules.includes(packageName(spec));
}

/**
 * The package's folder as Node resolves it from `from` (the app, or a
 * dependency's own folder for its nested node_modules), outwards: npm
 * workspaces hoist to the root.
 */
function packageDir(name, from = app) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
    if (path.dirname(dir) === dir) return null;
  }
}

/** An Expo module or a React Native library with Android or iOS code. */
function isNative(dir) {
  if (!dir) return false;
  if (existsSync(path.join(dir, "expo-module.config.json"))) return true;
  if (existsSync(path.join(dir, "android", "build.gradle")) || existsSync(path.join(dir, "android", "build.gradle.kts"))) return true;
  if (existsSync(path.join(dir, "ReactAndroid"))) return true;
  if (readdirSync(dir).some((f) => f.endsWith(".podspec"))) return true;
  return false;
}

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sourceFiles(p);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) && !/\.test\.(ts|tsx|js)$/.test(name) ? [p] : [];
  });
}

const IMPORT_PATTERNS = [
  /(?:^|\n)\s*(?:import|export)\s[^;]*?\sfrom\s*["']([^"']+)["']/g,
  /(?:^|\n)\s*import\s*["']([^"']+)["']/g,
  /\b(?:require|import)\(\s*["']([^"']+)["']\s*\)/g,
];

/** package → where it's imported from */
const imported = new Map();
const note = (spec, from) => {
  if (!isBare(spec)) return;
  const name = packageName(spec);
  if (!imported.has(name)) imported.set(name, from);
};

for (const file of sourceFiles(path.join(app, "src"))) {
  const text = readFileSync(file, "utf8");
  for (const re of IMPORT_PATTERNS) for (const m of text.matchAll(re)) note(m[1], path.relative(app, file));
}
if (pkg.main) note(pkg.main, "package.json main");
const appJson = JSON.parse(readFileSync(path.join(app, "app.json"), "utf8"));
for (const plugin of appJson.expo?.plugins ?? []) {
  const spec = Array.isArray(plugin) ? plugin[0] : plugin;
  if (typeof spec === "string") note(spec, "app.json plugins");
}

const problems = [];

for (const [name, from] of imported) {
  if (deps.has(name)) continue;
  const native = isNative(packageDir(name)) ? "native module " : "";
  const where = devDeps.has(name) ? "is only in devDependencies" : "is missing from apps/mobile/package.json";
  problems.push(`${native}${name} (imported by ${from}) ${where}: npx expo install ${name}`);
}

// A dependency's required (non-optional) peers must be installed where it
// can resolve them.
for (const name of deps) {
  const dir = packageDir(name);
  if (!dir) {
    problems.push(`${name} is in package.json but not installed: run npm ci at the root`);
    continue;
  }
  const depPkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const optional = depPkg.peerDependenciesMeta ?? {};
  for (const peer of Object.keys(depPkg.peerDependencies ?? {})) {
    if (optional[peer]?.optional || deps.has(peer)) continue;
    if (!packageDir(peer, dir)) problems.push(`${peer} (a peer of ${name}) is not installed: npx expo install ${peer}`);
  }
}

const native = [...deps].filter((name) => isNative(packageDir(name))).sort();

// What autolinking links: Expo modules and React Native libraries.
const autolinking = path.join(path.dirname(packageDir("expo-modules-autolinking", packageDir("expo"))), "expo-modules-autolinking", "bin", "expo-modules-autolinking.js");
const run = (...args) => JSON.parse(execFileSync(process.execPath, [autolinking, ...args, "--json"], { cwd: app, encoding: "utf8", maxBuffer: 64 << 20 }));
const linked = {};
for (const platform of ["android", "ios"]) {
  const expoModules = run("resolve", "-p", platform).modules.map((m) => m.packageName);
  const rnLibraries = Object.keys(run("react-native-config", "-p", platform).dependencies ?? {});
  linked[platform] = new Set([...expoModules, ...rnLibraries]);
}
// react-native itself is the host, not an autolinked library.
for (const name of native) {
  if (name === "react-native") continue;
  for (const platform of ["android", "ios"]) {
    if (!linked[platform].has(name)) problems.push(`native module ${name} is not autolinked on ${platform}`);
  }
}
console.log(`Native modules in apps/mobile/package.json (${native.length}):`);
for (const name of native) {
  const dir = packageDir(name);
  const version = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).version;
  console.log(`  ${name}@${version}  ${path.relative(app, dir)}`);
}

console.log(`\nAutolinked on Android (${linked.android.size}): ${[...linked.android].sort().join(", ")}`);

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`\nAll ${imported.size} imported packages are dependencies; every native module is declared and installed.`);

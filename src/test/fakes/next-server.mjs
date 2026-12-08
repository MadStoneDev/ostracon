// The real NextResponse; after() runs the callback once the handler's
// promise chain yields, and is recorded.
import fake from "./state.mjs";
export { NextResponse, NextRequest } from "next/server.js";
export function after(task) {
  const run = Promise.resolve().then(() => (typeof task === "function" ? task() : task));
  fake.afters.push(run);
}

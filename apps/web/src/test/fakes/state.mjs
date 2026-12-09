// Shared state for the fakes, reset by each test (src/test/helpers.mjs).
const fake = (globalThis.__ostraconFake ??= {});

export function resetFake() {
  Object.assign(fake, {
    db: {},
    /** access token -> user */
    tokens: {},
    /** auth users by id: { id, email } */
    users: {},
    /** The browser's signed-in user, or null. */
    cookieUser: null,
    /** The cookie session's access token (for its aal claim). */
    cookieToken: null,
    otps: {},
    rpc: {},
    rpcCalls: [],
    redis: { counts: new Map(), down: false },
    emails: [],
    uploads: [],
    /** Set to make the next R2 write throw. */
    r2Fails: false,
    privateObjects: [],
    pushes: [],
    afters: [],
    deletedAuthUsers: [],
    signOuts: 0,
    signIns: [],
    imageVerdict: { blocked: false, flagged: false, unchecked: false, reasons: [] },
  });
  return fake;
}

export default fake;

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
    /** A table whose reads fail. */
    failSelect: null,
    /** A database function whose calls fail (its plain name). */
    failRpc: null,
    /** Called with the table's name just before an update runs (races). */
    beforeUpdate: null,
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

// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  EMPTY_VAULT,
  MAX_ACCOUNTS,
  canSignIn,
  deriveKey,
  deviceHash,
  isDeviceId,
  newDeviceId,
  nextAccount,
  normaliseVault,
  openVault,
  sealVault,
  signedInCount,
  stashAccount,
  withoutAccount,
} from "./vault.ts";

const id = (n) => `aaaaaaaa-0000-0000-0000-00000000000${n}`;

test("stashing keeps the newest first and leaves the active account out", () => {
  let v = stashAccount(EMPTY_VAULT, { id: id(1), rt: "r1" }, id(2), 1000);
  v = stashAccount(v, { id: id(3), rt: "r3" }, id(2), 2000);
  assert.deepEqual(v.accounts.map((a) => a.id), [id(3), id(1)]);
  // Stashing the same account again replaces its token.
  v = stashAccount(v, { id: id(1), rt: "r1b" }, id(2), 3000);
  assert.deepEqual(v.accounts.map((a) => [a.id, a.rt]), [[id(1), "r1b"], [id(3), "r3"]]);
  // The account becoming active never stays in the vault.
  v = stashAccount(v, { id: id(2), rt: "r2" }, id(1), 4000);
  assert.deepEqual(v.accounts.map((a) => a.id), [id(2), id(3)]);
  assert.equal(nextAccount(v)?.id, id(2));
  assert.deepEqual(withoutAccount(v, id(2)).accounts.map((a) => a.id), [id(3)]);
});

test("up to five accounts per browser, the active one included", () => {
  let v = EMPTY_VAULT;
  for (let n = 1; n <= 4; n++) v = stashAccount(v, { id: id(n), rt: `r${n}` }, id(9), n);
  assert.equal(MAX_ACCOUNTS, 5);
  assert.equal(signedInCount(v, id(9)), 5);
  assert.equal(canSignIn(v, id(9), id(8)), false, "a sixth account is refused");
  assert.equal(canSignIn(v, id(9), id(2)), true, "an account already here is fine");
  assert.equal(canSignIn(v, id(9), id(9)), true);
  assert.equal(canSignIn(withoutAccount(v, id(1)), id(9), id(8)), true);
  assert.equal(signedInCount(v, null), 4);
  // Never more than four kept, whatever the cookie says.
  const many = { v: 1, accounts: [1, 2, 3, 4, 5, 6].map((n) => ({ id: id(n), rt: "r", ts: n })) };
  assert.equal(normaliseVault(many).accounts.length, 4);
});

test("bad entries are dropped", () => {
  const v = normaliseVault({
    accounts: [
      { id: "nope", rt: "r", ts: 1 },
      { id: id(1), rt: "", ts: 1 },
      { id: id(2), rt: "r", ts: "x" },
      { id: id(3), rt: "r", ts: 1 },
      { id: id(3), rt: "older", ts: 0 },
    ],
  });
  assert.deepEqual(v.accounts, [{ id: id(3), rt: "r", ts: 1 }]);
  assert.deepEqual(normaliseVault(null), EMPTY_VAULT);
  assert.deepEqual(normaliseVault({ accounts: "x" }), EMPTY_VAULT);
});

test("the vault is sealed: round trip, tamper and wrong key", async () => {
  const key = await deriveKey("a long server secret", "vault");
  const other = await deriveKey("a different secret", "vault");
  const v = stashAccount(EMPTY_VAULT, { id: id(1), rt: "refresh-1" }, null, 5);
  const sealed = await sealVault(v, key);
  assert.match(sealed, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.ok(!sealed.includes("refresh-1"), "the token is not readable");
  assert.deepEqual(await openVault(sealed, key), v);
  assert.deepEqual(await openVault(sealed, other), EMPTY_VAULT);
  // Tampering: flip one bit of the decoded bytes, so the cookie always
  // changes. (Swapping a base64 character was a no-op whenever the character
  // was already the replacement, and the vault then opened.)
  const flipBit = (sealedValue, part, byteIndex) => {
    const parts = sealedValue.split(".");
    const bytes = Buffer.from(parts[part], "base64url");
    const i = byteIndex < 0 ? bytes.length + byteIndex : byteIndex;
    bytes[i] ^= 0x01;
    parts[part] = bytes.toString("base64url");
    const out = parts.join(".");
    assert.notEqual(out, sealedValue, "the tampered cookie differs");
    return out;
  };
  assert.deepEqual(await openVault(flipBit(sealed, 2, 0), key), EMPTY_VAULT, "ciphertext changed");
  assert.deepEqual(await openVault(flipBit(sealed, 2, -1), key), EMPTY_VAULT, "tag changed");
  assert.deepEqual(await openVault(flipBit(sealed, 1, 0), key), EMPTY_VAULT, "IV changed");
  assert.deepEqual(await openVault("garbage", key), EMPTY_VAULT);
  assert.deepEqual(await openVault(undefined, key), EMPTY_VAULT);
  // A fresh IV every time.
  assert.notEqual(await sealVault(v, key), sealed);
});

test("device hashes are keyed, stable and hex", async () => {
  const key = await deriveKey("secret", "device");
  const vaultKey = await deriveKey("secret", "vault");
  assert.notDeepEqual(key, vaultKey, "one key per purpose");
  const device = newDeviceId();
  assert.ok(isDeviceId(device));
  assert.ok(!isDeviceId("short"));
  assert.ok(!isDeviceId("has spaces in it, which is not allowed"));
  const h = await deviceHash(device, key);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(await deviceHash(device, key), h);
  assert.notEqual(await deviceHash(device, vaultKey), h);
  assert.notEqual(await deviceHash(newDeviceId(), key), h);
});

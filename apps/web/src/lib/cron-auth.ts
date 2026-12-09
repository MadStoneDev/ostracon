/**
 * Cron routes are called by Coolify Scheduled Tasks with
 * `Authorization: Bearer $CRON_SECRET`. Refuses everything if the secret
 * isn't set. Import-free for `node --test`.
 */
export function isAuthorizedCron(
  authorization: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || !authorization) return false;
  const expected = `Bearer ${secret}`;
  if (authorization.length !== expected.length) return false;
  // Constant-time compare.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= authorization.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

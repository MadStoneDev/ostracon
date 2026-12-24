/**
 * Whether the account on screen is site staff (an admin or a moderator),
 * for the one thing that depends on it outside React: a link to Admin opens
 * the website for staff and says "not in the app" to everyone else
 * (src/lib/open.ts). Set by src/state/accounts.tsx whenever the account or
 * its profile changes. It opens nothing by itself: the website checks who's
 * signed in. Pure, for `node --test`.
 */

type StaffFields = { id?: string; is_admin?: boolean | null; is_moderator?: boolean | null };

/** Staff, by this profile, for this account (not the one just switched from). */
export function isStaffAccount(profile: StaffFields | null | undefined, accountId: string | null | undefined): boolean {
  return !!profile && !!accountId && profile.id === accountId && (!!profile.is_admin || !!profile.is_moderator);
}

let staff = false;

export const staffStatus = {
  set: (value: boolean) => {
    staff = value;
  },
  get: () => staff,
};

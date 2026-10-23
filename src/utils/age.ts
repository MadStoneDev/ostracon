export const NSFW_MIN_AGE = 21;

export function calculateAge(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age;
}

export function isAgeVerifiedAdult(dob: string | null | undefined): boolean {
  const age = calculateAge(dob);
  return age !== null && age >= NSFW_MIN_AGE;
}

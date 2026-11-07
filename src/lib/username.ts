export const USERNAME_MIN = 3
export const USERNAME_MAX = 20

const USERNAME_PATTERN = /^[a-z0-9_]+$/

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function validateUsername(value: string): string | null {
  const candidate = normalizeUsername(value)
  if (candidate.length < USERNAME_MIN) return `Username must be at least ${USERNAME_MIN} characters`
  if (candidate.length > USERNAME_MAX) return `Username can be at most ${USERNAME_MAX} characters`
  if (!USERNAME_PATTERN.test(candidate)) return 'Usernames can only use letters, numbers and underscores'
  return null
}

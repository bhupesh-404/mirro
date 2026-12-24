const USER_COLORS = ['#E11D48', '#D97706', '#16A34A', '#0891B2', '#2563EB', '#7C3AED', '#C026D3', '#EA580C', '#0D9488', '#4F46E5'];

/** A stable colour per user id, used for cursors, selections and avatars. */
export function colorForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  return USER_COLORS[Math.abs(hash) % USER_COLORS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

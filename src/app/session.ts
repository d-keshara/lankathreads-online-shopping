// Demo sign-in for the shop system: one tap per role, kept in this browser.
// A real client build uses Supabase Auth (email for the owner and staff).

export type StaffSession = { role: 'owner' | 'packer'; name: string };

const KEY = 'threads.staff';

export function readSession(): StaffSession | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}

export function writeSession(s: StaffSession | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}

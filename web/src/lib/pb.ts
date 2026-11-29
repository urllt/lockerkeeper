import PocketBase from 'pocketbase';

/** Shared PocketBase client. The frontend is served by PocketBase itself, so '/' is the API. */
export const pb = new PocketBase(import.meta.env.VITE_PB_URL || '/');

// Several lists are loaded in parallel; don't let the SDK cancel "duplicate" requests.
pb.autoCancellation(false);

/** Request options for public (not logged in) access with the team's secret key. */
export const withKey = (key: string) => ({ headers: { 'X-Team-Key': key } });

export function errorMessage(err: unknown): string {
	const e = err as { status?: number; response?: { message?: string; data?: Record<string, { message: string }> } };
	if (e?.status === 0) return 'Server nicht erreichbar.';
	const fields = e?.response?.data ? Object.entries(e.response.data) : [];
	if (fields.length) return fields.map(([k, v]) => `${k}: ${v.message}`).join(', ');
	return e?.response?.message || String(err);
}

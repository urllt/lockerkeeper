// Light / dark mode. "auto" follows the device setting. The choice is stored in the
// browser's localStorage (stays on this device, is never sent to the server).
export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'lockerkeeper:theme';

function read(): Theme {
	try {
		const t = localStorage.getItem(KEY);
		return t === 'light' || t === 'dark' ? t : 'auto';
	} catch {
		return 'auto';
	}
}

export const theme = $state<{ value: Theme }>({ value: read() });

/** Status bar color of the home screen app (meta theme-color, also set in static/theme.js). */
const BAR = { light: '#ffffff', dark: '#1c1d21' };
function statusBar(value: Theme) {
	for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
		m.content = BAR[value === 'auto' ? (m.media.includes('dark') ? 'dark' : 'light') : value];
	}
}

export function setTheme(value: Theme) {
	theme.value = value;
	try {
		if (value === 'auto') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, value);
	} catch {
		// private mode etc. – still applied for this visit
	}
	if (value === 'auto') delete document.documentElement.dataset.theme;
	else document.documentElement.dataset.theme = value;
	statusBar(value);
}

const ORDER: Theme[] = ['auto', 'light', 'dark'];
export const nextTheme = (t: Theme): Theme => ORDER[(ORDER.indexOf(t) + 1) % ORDER.length];
export const themeLabel: Record<Theme, string> = { auto: 'Automatisch (wie Gerät)', light: 'Hell', dark: 'Dunkel' };

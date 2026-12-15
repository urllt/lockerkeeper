// Old addresses (until December 2026: /admin/…, German) – bookmarks, sent e-mails and push
// messages, home screen apps. They lead to the new address of the same page (query kept).
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

const NEW: Record<string, string> = {
	'': '/duties',
	events: '/events',
	members: '/members',
	'kasse/meine': '/fund',
	kasse: '/fund/transactions',
	'kasse/strafen': '/fund/penalties',
	'kasse/katalog': '/fund/catalog',
	'kasse/beitraege': '/fund/contributions',
	log: '/log',
	settings: '/settings',
	profile: '/profile'
};

export const load: PageLoad = ({ params, url }) => {
	redirect(301, (NEW[params.path.replace(/\/+$/, '')] ?? '/events') + url.search);
};

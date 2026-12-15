<script lang="ts">
	// Old team links (/t/<code>#termine/kalender, until December 2026) – already shared in chats
	// and on home screens. They open the same view under the new address /team/<code>/….
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';

	const NEW: Record<string, string> = {
		dienste: 'duties',
		termine: 'events',
		'termine/kalender': 'events/calendar',
		kasse: 'fund',
		'kasse/meine': 'fund',
		'kasse/buchungen': 'fund/transactions',
		'kasse/strafen': 'fund/penalties',
		'kasse/katalog': 'fund/catalog',
		'kasse/beitraege': 'fund/contributions'
	};

	onMount(() => {
		const view = NEW[location.hash.replace(/^#/, '')] ?? 'events';
		const preview = page.url.searchParams.has('ansicht') || page.url.searchParams.has('preview');
		const target = resolve('/team/[key]/[...view]', { key: page.params.key ?? '', view });
		goto(target + (preview ? '?preview' : ''), { replaceState: true });
	});
</script>

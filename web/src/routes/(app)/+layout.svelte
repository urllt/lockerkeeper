<script lang="ts">
	import { CalendarDays, ChartColumn, CircleAlert, History, Settings, Shirt, Users, Wallet } from '@lucide/svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, isCoach } from '#lib/auth.svelte.ts';
	import { admin, reload } from '#lib/admin-store.svelte.ts';
	import { reloadTreasury, treasury } from '#lib/treasury-store.svelte.ts';
	import { onReturn } from '#lib/refresh.ts';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import TeamSwitch from '#lib/components/TeamSwitch.svelte';
	import { loadMyTeams, myTeams, switchTeam } from '#lib/teams.svelte.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { errorMessage } from '#lib/pb.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	$effect(() => {
		if (auth.user) reload();
		else admin.data = null;
	});

	// The teams of the account (for switching) – again when another account logs in or the team changes.
	$effect(() => {
		void auth.user?.id;
		void auth.user?.team;
		loadMyTeams();
	});

	// Not logged in: to the login page – and back here afterwards (links from e-mails etc.).
	$effect(() => {
		if (!auth.user) goto(`${resolve('/login')}?next=${encodeURIComponent(page.url.pathname + page.url.search)}`, { replaceState: true });
	});

	// Links from e-mails and push messages carry ?team=…: open that team (if the account is in it).
	let handled = '';
	$effect(() => {
		const user = auth.user;
		const url = page.url;
		if (!user) return;
		const want = url.searchParams.get('team');
		if (!want || handled === url.href) return;
		const t = myTeams.list.find((x) => x.team === want);
		if (want !== user.team && !t) return; // list still loading (or not in that team)
		handled = url.href;
		const strip = () => {
			const clean = new URL(url.href);
			clean.searchParams.delete('team');
			goto(clean.pathname + clean.search + clean.hash, { replaceState: true });
		};
		if (want === user.team || t?.status !== 'approved') return strip();
		switchTeam(want)
			.then(() => showToast(`Du bist jetzt in ${t.name}.`, 'info'))
			.catch((e) => showToast(errorMessage(e)))
			.finally(strip);
	});
	const pendingTeams = $derived(myTeams.list.filter((t) => t.status !== 'approved'));

	// Back in the app after a while: load the team data (and the team fund, if open) again.
	$effect(() =>
		onReturn(() => {
			if (!auth.user) return;
			reload();
			if (treasury.loaded) reloadTreasury();
		})
	);

	// ---- Tabs depending on the permission -------------------------------------------------
	const tabs = $derived([
		{ href: resolve('/(app)/duties'), label: 'Dienste', icon: Shirt },
		{ href: resolve('/(app)/events/[[view=eventview]]', {}), label: 'Termine', icon: CalendarDays },
		{ href: resolve('/(app)/members'), label: 'Mitglieder', icon: Users },
		{ href: resolve('/(app)/fund'), label: 'Kasse', icon: Wallet }, // opens "Übersicht"
		{ href: resolve('/(app)/stats'), label: 'Statistik', icon: ChartColumn },
		{ href: resolve('/(app)/log'), label: 'Protokoll', icon: History },
		...(isCoach() ? [{ href: resolve('/(app)/settings'), label: 'Einstellungen', icon: Settings }] : [])
	]);
	// A tab is active on all its pages (Kasse: all sub-tabs, although it opens "Übersicht").
	// A tab is active on all its pages: /fund/penalties belongs to "Kasse", /events/calendar to "Termine".
	const section = (path: string) => path.split('/')[1] ?? '';
	const isActive = (href: string) => section(page.url.pathname) === section(href);
	// Name of the open tab as (invisible) heading level 2 – screen readers get a clean outline.
	const current = $derived(tabs.find((t) => isActive(t.href))?.label ?? '');
	// ?preview: show the public view although logged in (otherwise it goes to the login area).
	const publicLink = $derived(
		admin.data ? `${resolve('/team/[key]/[...view]', { key: admin.data.team.public_key, view: 'events' })}?preview` : ''
	);
	// Team settings: coach only. (The change log is for everybody – without accounts and health data.)
	const forbidden = $derived(page.url.pathname.startsWith(resolve('/(app)/settings')) && !isCoach());
</script>

{#if !auth.user}
	<p class="muted">Weiter zur Anmeldung …</p>
{:else if !auth.user.team}
	<!-- Account without an active team (all requests still waiting, or left the last team). -->
	<h1>Noch kein Team</h1>
	{#if pendingTeams.length}
		<p>Deine Anfrage wartet auf die Freigabe durch den Trainer:</p>
		<ul class="pending-teams">
			{#each pendingTeams as t (t.id)}<li><strong>{t.name}</strong> <span class="badge">wartet auf Freigabe</span></li>{/each}
		</ul>
		<p class="muted small">Sobald du freigeschaltet bist, kannst du hier loslegen.</p>
	{:else}
		<p>Dein Konto ist im Moment in keinem Team.</p>
		<p class="muted small">Um einem Team beizutreten, öffne den Einladungslink, den du vom Trainer bekommst.</p>
	{/if}
	{#if page.url.pathname.startsWith(resolve('/(app)/profile'))}
		{@render children()}
	{:else}
		<a href={resolve('/(app)/profile')}>Zu meinem Profil</a>
	{/if}
{:else}
	<h1>{admin.data?.team.name ?? 'Mein Team'}</h1>
	<TeamSwitch />

	<!-- Larger screens: tabs at the top. Phones: the bar at the bottom (BottomNav). -->
	<nav class="tabs top-tabs">
		{#each tabs as t (t.href)}
			<a href={t.href} class:active={isActive(t.href)}>{t.label}</a>
		{/each}
		{#if publicLink}<a href={publicLink} class="public-link">Öffentliche Ansicht ↗</a>{/if}
	</nav>
	<BottomNav {tabs} {isActive} {publicLink} />
	{#if current}<h2 class="sr-only">{current}</h2>{/if}

	{#if admin.error}<p class="error"><CircleAlert size={16} /> {admin.error}</p>{/if}

	{#if forbidden}
		<p class="notice">Dieser Bereich ist nur für Trainer.</p>
	{:else if admin.data}
		{@render children()}
	{:else if admin.loading}
		<p class="muted">Lade …</p>
	{/if}
{/if}

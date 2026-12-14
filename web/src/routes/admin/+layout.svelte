<script lang="ts">
	import { CalendarDays, CircleAlert, History, Settings, Shirt, Users, Wallet } from '@lucide/svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { auth, isCoach, login, loginWithCode, requestCode } from '#lib/auth.svelte.ts';
	import { admin, reload } from '#lib/admin-store.svelte.ts';
	import { reloadTreasury, treasury } from '#lib/treasury-store.svelte.ts';
	import { onReturn } from '#lib/refresh.ts';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import { errorMessage } from '#lib/pb.ts';
	import { codeDigits } from '#lib/validation.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// ---- Login: e-mail code (default) or password ---------------------------------------
	let mode = $state<'code' | 'password'>('code');
	let email = $state('');
	let password = $state('');
	let code = $state('');
	let otpId = $state('');
	let loginError = $state('');
	let info = $state('');
	let busy = $state(false);

	$effect(() => {
		if (auth.user) reload();
		else admin.data = null;
	});

	// Back in the app after a while: load the team data (and the team fund, if open) again.
	$effect(() =>
		onReturn(() => {
			if (!auth.user) return;
			reload();
			if (treasury.loaded) reloadTreasury();
		})
	);

	function explain(err: unknown) {
		const e = err as { status?: number; response?: { message?: string } };
		if (e.status === 403) return e.response?.message || 'Dein Konto wartet noch auf die Freigabe durch den Trainer.';
		if (e.status === 429) return 'Zu viele Versuche. Bitte warte eine Minute.';
		if (e.status === 400) return mode === 'code' ? 'Der Code ist falsch oder abgelaufen.' : 'E-Mail oder Passwort falsch.';
		return errorMessage(err);
	}

	async function run(fn: () => Promise<void>) {
		busy = true;
		loginError = '';
		try {
			await fn();
		} catch (err) {
			loginError = explain(err);
		} finally {
			busy = false;
		}
	}

	const sendCode = (e: SubmitEvent) => {
		e.preventDefault();
		return run(async () => {
			otpId = await requestCode(email.trim());
			info = `Wir haben dir einen 6-stelligen Code an ${email.trim()} geschickt (auch im Spam-Ordner nachsehen).`;
		});
	};
	const checkCode = (e: SubmitEvent) => {
		e.preventDefault();
		if (code.length !== 6) {
			loginError = 'Der Code hat 6 Ziffern – bitte vollständig eingeben.';
			return;
		}
		return run(async () => {
			await loginWithCode(otpId, code);
			code = '';
			otpId = '';
			info = '';
		});
	};
	const withPassword = (e: SubmitEvent) => {
		e.preventDefault();
		return run(async () => {
			await login(email.trim(), password);
			password = '';
		});
	};
	function switchMode(m: typeof mode) {
		mode = m;
		loginError = '';
		info = '';
		otpId = '';
	}

	// ---- Tabs depending on the permission -------------------------------------------------
	const tabs = $derived([
		{ href: resolve('/admin'), label: 'Dienste', icon: Shirt },
		{ href: resolve('/admin/events'), label: 'Termine', icon: CalendarDays },
		{ href: resolve('/admin/members'), label: 'Mitglieder', icon: Users },
		{ href: resolve('/admin/kasse/meine'), label: 'Kasse', icon: Wallet }, // opens "Übersicht"
		{ href: resolve('/admin/log'), label: 'Protokoll', icon: History },
		...(isCoach() ? [{ href: resolve('/admin/settings'), label: 'Einstellungen', icon: Settings }] : [])
	]);
	// A tab is active on all its pages (Kasse: all sub-tabs, although it opens "Übersicht").
	const section = (href: string) => (href.startsWith(resolve('/admin/kasse')) ? resolve('/admin/kasse') : href);
	const isActive = (href: string) =>
		href === resolve('/admin') ? page.url.pathname === href : page.url.pathname.startsWith(section(href));
	// ?ansicht: show the public view although logged in (otherwise it goes to the login area).
	const publicLink = $derived(admin.data ? `${resolve('/t/[key]', { key: admin.data.team.public_key })}?ansicht` : '');
	// Team settings: coach only. (The change log is for everybody – without accounts and health data.)
	const forbidden = $derived(page.url.pathname.startsWith('/admin/settings') && !isCoach());
</script>

{#if !auth.user}
	<h1>Anmelden</h1>
	<div class="card stack">
		{#if mode === 'code'}
			{#if !otpId}
				<form class="stack" onsubmit={sendCode}>
					<label class="field">E-Mail <input type="email" autocomplete="email" bind:value={email} required /></label>
					<button class="primary" type="submit" disabled={busy}>Code per E-Mail senden</button>
				</form>
			{:else}
				<p class="notice">{info}</p>
				<form class="stack" onsubmit={checkCode}>
					<label class="field">
						Code
						<input
							inputmode="numeric"
							autocomplete="one-time-code"
							bind:value={() => code, (v) => (code = codeDigits(v))}
							required
						/>
					</label>
					<button class="primary" type="submit" disabled={busy}>Anmelden</button>
					<button type="button" class="small" onclick={() => switchMode('code')}>Andere E-Mail / neuen Code</button>
				</form>
			{/if}
		{:else}
			<form class="stack" onsubmit={withPassword}>
				<label class="field">E-Mail <input type="email" autocomplete="username" bind:value={email} required /></label>
				<label class="field">Passwort <input type="password" autocomplete="current-password" bind:value={password} required /></label>
				<button class="primary" type="submit" disabled={busy}>Anmelden</button>
			</form>
		{/if}
		{#if loginError}<p class="error">{loginError}</p>{/if}
		<p class="muted small">
			{#if mode === 'code'}
				<button class="link" type="button" onclick={() => switchMode('password')}>Mit Passwort anmelden</button>
			{:else}
				<button class="link" type="button" onclick={() => switchMode('code')}>Stattdessen Code per E-Mail</button>
			{/if}
		</p>
	</div>
	<p class="muted small">Noch kein Konto? Den Einladungslink bekommst du vom Trainer.</p>
	<a href={resolve('/')}>← Zur Startseite</a>
{:else}
	<h1>{admin.data?.team.name ?? 'Mein Team'}</h1>

	<!-- Larger screens: tabs at the top. Phones: the bar at the bottom (BottomNav). -->
	<nav class="tabs top-tabs">
		{#each tabs as t (t.href)}
			<a href={t.href} class:active={isActive(t.href)}>{t.label}</a>
		{/each}
		{#if publicLink}<a href={publicLink} class="public-link">Öffentliche Ansicht ↗</a>{/if}
	</nav>
	<BottomNav {tabs} {isActive} {publicLink} />

	{#if admin.error}<p class="error"><CircleAlert size={16} /> {admin.error}</p>{/if}

	{#if forbidden}
		<p class="notice">Dieser Bereich ist nur für Trainer.</p>
	{:else if admin.data}
		{@render children()}
	{:else if admin.loading}
		<p class="muted">Lade …</p>
	{/if}
{/if}

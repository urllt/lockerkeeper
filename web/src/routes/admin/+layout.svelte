<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { auth, login } from '#lib/auth.svelte.ts';
	import { admin, reload } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury } from '#lib/treasury-store.svelte.ts';
	import { errorMessage } from '#lib/pb.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	let email = $state('');
	let password = $state('');
	let loginError = $state('');
	let busy = $state(false);

	$effect(() => {
		if (auth.user) reload();
		else admin.data = null;
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		loginError = '';
		try {
			await login(email, password);
			password = '';
		} catch (err) {
			loginError = (err as { status?: number }).status === 400 ? 'E-Mail oder Passwort falsch.' : errorMessage(err);
		} finally {
			busy = false;
		}
	}

	const tabs = $derived([
		{ href: resolve('/admin'), label: 'Dienste' },
		{ href: resolve('/admin/events'), label: 'Termine' },
		{ href: resolve('/admin/members'), label: 'Mitglieder' },
		// Team fund: only for coach and treasurer logins.
		...(canManageTreasury() ? [{ href: resolve('/admin/kasse'), label: 'Kasse' }] : []),
		{ href: resolve('/admin/log'), label: 'Protokoll' },
		{ href: resolve('/admin/settings'), label: 'Einstellungen' }
	]);
	const isActive = (href: string) =>
		href === resolve('/admin') ? page.url.pathname === href : page.url.pathname.startsWith(href);
	const publicLink = $derived(admin.data ? resolve('/t/[key]', { key: admin.data.team.public_key }) : '');
</script>

{#if !auth.user}
	<h1>Login</h1>
	<p class="muted">Für Trainer und Kassenwarte. Spieler brauchen keinen Login.</p>
	<form class="card stack" onsubmit={submit}>
		<label class="field">E-Mail <input type="email" autocomplete="username" bind:value={email} required /></label>
		<label class="field">
			Passwort <input type="password" autocomplete="current-password" bind:value={password} required />
		</label>
		{#if loginError}<p class="error">{loginError}</p>{/if}
		<button class="primary" type="submit" disabled={busy}>Einloggen</button>
	</form>
	<a href={resolve('/')}>← Zur Startseite</a>
{:else}
	<h1>{admin.data?.team.name ?? 'Verwaltung'}</h1>

	<nav class="tabs">
		{#each tabs as t (t.href)}
			<a href={t.href} class:active={isActive(t.href)}>{t.label}</a>
		{/each}
		{#if publicLink}<a href={publicLink} class="public-link">Öffentliche Ansicht ↗</a>{/if}
	</nav>

	{#if admin.error}<p class="error">⚠️ {admin.error}</p>{/if}

	{#if admin.data}
		{@render children()}
	{:else if admin.loading}
		<p class="muted">Lade …</p>
	{/if}
{/if}

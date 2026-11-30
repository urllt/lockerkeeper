<script lang="ts">
	// Always-visible bar: app name on the left, login / profile on the right.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, avatarUrl, logout, roleLabel } from '../auth.svelte';
	import { formatDate } from '../format';
	import Avatar from './Avatar.svelte';
	import ball from '../assets/favicon.svg';

	let open = $state(false);
	let menu = $state<HTMLElement>();

	const user = $derived(auth.user);
	const displayName = $derived(user?.name || user?.email.split('@')[0] || '');

	function onWindowClick(e: MouseEvent) {
		if (open && menu && !menu.contains(e.target as Node)) open = false;
	}

	function signOut() {
		open = false;
		logout();
		goto(resolve('/'));
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={(e) => e.key === 'Escape' && (open = false)} />

<header class="topbar">
	<div class="inner">
		<a class="brand" href={resolve('/')}><img src={ball} alt="" width="26" height="26" /> Team-Dienste</a>

		{#if user}
			<div class="menu" bind:this={menu}>
				<button
					class="profile-button"
					onclick={() => (open = !open)}
					aria-haspopup="true"
					aria-expanded={open}
					title="Mein Profil"
				>
					<span class="who">{displayName}</span>
					<Avatar src={avatarUrl(user)} size={34} alt="" />
				</button>

				{#if open}
					<div class="panel" role="dialog" aria-label="Mein Profil">
						<div class="row">
							<Avatar src={avatarUrl(user, '200x200')} size={56} alt="" />
							<div>
								<strong>{user.name || 'Kein Name hinterlegt'}</strong>
								<div class="muted small">{roleLabel[user.role] ?? user.role}</div>
							</div>
						</div>
						<dl>
							<dt>E-Mail</dt>
							<dd>{user.email}</dd>
							<dt>Team</dt>
							<dd>{user.expand?.team?.name ?? '–'}</dd>
							<dt>Rolle</dt>
							<dd>{roleLabel[user.role] ?? user.role}</dd>
							<dt>Konto seit</dt>
							<dd>{user.created ? formatDate(user.created) : '–'}</dd>
						</dl>
						<div class="actions">
							<a class="button small" href={resolve('/admin')} onclick={() => (open = false)}>Verwaltung</a>
							<a class="button small" href={resolve('/admin/profile')} onclick={() => (open = false)}>Profil bearbeiten</a>
							<button class="small danger" onclick={signOut}>Abmelden</button>
						</div>
					</div>
				{/if}
			</div>
		{:else}
			<a class="profile-button" href={resolve('/admin')} title="Login für Trainer:in & Kassenwart:in">
				<span class="who">Login</span>
				<Avatar size={34} />
			</a>
		{/if}
	</div>
</header>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		background: var(--card);
		border-bottom: 1px solid var(--line);
	}
	.inner {
		max-width: 1000px;
		margin: 0 auto;
		padding: 0.45rem 1rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-weight: 700;
		text-decoration: none;
		color: var(--text);
	}
	.menu {
		position: relative;
	}
	.profile-button {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.2rem 0.2rem 0.2rem 0.75rem;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--text);
		text-decoration: none;
		font: inherit;
		cursor: pointer;
	}
	.profile-button:hover {
		border-color: var(--accent);
	}
	.who {
		max-width: 10rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.9rem;
	}
	.panel {
		position: absolute;
		right: 0;
		top: calc(100% + 0.5rem);
		width: min(20rem, calc(100vw - 2rem));
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.15);
		padding: 1rem;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.3rem 0.8rem;
		margin: 1rem 0;
		font-size: 0.9rem;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
</style>

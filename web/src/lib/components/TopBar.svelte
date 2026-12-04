<script lang="ts">
	// Always-visible bar: app name on the left, login / profile on the right.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, avatarUrl, logout, permissionText } from '../auth.svelte';
	import { roleLabels } from '../checklist';
	import { admin } from '../admin-store.svelte';
	import { formatDate } from '../format';
	import Avatar from './Avatar.svelte';
	import { club } from '../club';
	import { nextTheme, setTheme, theme, themeLabel, type Theme } from '../theme.svelte';
	import { Moon, Sun, SunMoon } from '@lucide/svelte';

	const themeIcon: Record<Theme, typeof Sun> = { auto: SunMoon, light: Sun, dark: Moon };
	const ThemeIcon = $derived(themeIcon[theme.value]);

	let open = $state(false);
	let menu = $state<HTMLElement>();

	const user = $derived(auth.user);
	const myMember = $derived(admin.data?.members.find((m) => m.id === user?.member));
	const myRoles = $derived(myMember ? roleLabels(myMember) : 'nicht mit einem Namen verknüpft');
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
		<a class="brand" href={resolve('/')}>
			<span class="crest" aria-hidden="true">{club.short}</span>
			<span class="names">
				<span class="app">Kabinenwart</span>
				<span class="club">{club.name}<span class="dept"> · {club.department}</span></span>
			</span>
		</a>

		<div class="right">
		<button
			class="theme-button"
			onclick={() => setTheme(nextTheme(theme.value))}
			title={`Darstellung: ${themeLabel[theme.value]} – klicken für ${themeLabel[nextTheme(theme.value)]}`}
			aria-label={`Darstellung: ${themeLabel[theme.value]}`}
		>
			<ThemeIcon size={18} />
		</button>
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
								<div class="muted small">{myRoles}</div>
							</div>
						</div>
						<dl>
							<dt>E-Mail</dt>
							<dd>{user.email}</dd>
							<dt>Team</dt>
							<dd>{user.expand?.team?.name ?? '–'}</dd>
							<dt>Rollen</dt>
							<dd>{myRoles}</dd>
							<dt>Rechte</dt>
							<dd>{permissionText()}</dd>
							<dt>Konto seit</dt>
							<dd>{user.created ? formatDate(user.created) : '–'}</dd>
						</dl>
						<div class="actions">
							<a class="button small" href={resolve('/admin')} onclick={() => (open = false)}>Mein Team</a>
							<a class="button small" href={resolve('/admin/profile')} onclick={() => (open = false)}>Profil bearbeiten</a>
							<button class="small danger" onclick={signOut}>Abmelden</button>
						</div>
					</div>
				{/if}
			</div>
		{:else}
			<a class="profile-button" href={resolve('/admin')} title="Anmelden">
				<span class="who">Anmelden</span>
				<Avatar size={34} />
			</a>
		{/if}
		</div>
	</div>
</header>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		background: var(--card);
		border-top: 3px solid var(--accent-fill);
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
		gap: 0.55rem;
		text-decoration: none;
		color: var(--text);
		min-width: 0;
	}
	.crest {
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--accent-fill);
		color: #fff;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-head);
		font-weight: 700;
		font-size: 0.9rem;
		letter-spacing: 0.02em;
	}
	.names {
		display: flex;
		flex-direction: column;
		line-height: 1.05;
		min-width: 0;
	}
	.app {
		font-family: var(--font-head);
		font-weight: 700;
		font-size: 1.25rem;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}
	.club {
		font-size: 0.72rem;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.menu {
		position: relative;
	}
	.right {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.theme-button {
		width: 2.4rem;
		height: 2.4rem;
		border-radius: 50%;
		padding: 0;
		justify-content: center;
		font-size: 1.05rem;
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
	@media (max-width: 420px) {
		.dept {
			display: none;
		}
	}
</style>

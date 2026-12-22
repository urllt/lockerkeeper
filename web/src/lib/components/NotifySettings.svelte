<script lang="ts">
	// Profile: which notifications by e-mail and by push, and push on this device.
	import { onMount } from 'svelte';
	import { pb, errorMessage } from '../pb';
	import { auth, isCoach } from '../auth.svelte';
	import { showToast } from '../toast.svelte';
	import { disablePush, enablePush, pushState, testPush, type PushState } from '../push';
	import type { StaffUser } from '../types';

	const user = $derived(auth.user!);
	let status = $state<PushState | 'loading'>('loading');
	let busy = $state(false);
	let devices = $state<string[]>([]);

	type Pref = 'no_vote_mails' | 'no_vote_push' | 'no_penalty_mails' | 'no_penalty_push' | 'no_request_mails' | 'no_request_push';
	type Row = { label: string; hint: string; mail: Pref; push: Pref };
	const coachRow: Row = {
		label: 'Wenn jemand ein Konto in meinem Team anfragt',
		hint: 'nur für Trainer – damit niemand lange auf die Freigabe wartet',
		mail: 'no_request_mails',
		push: 'no_request_push'
	};
	const rows = $derived<Row[]>([
		{ label: 'Erinnerung, wenn ich bei einem Training oder Spiel noch nicht abgestimmt habe', hint: 'etwa 24 Stunden vor der Antwortfrist', mail: 'no_vote_mails', push: 'no_vote_push' },
		{ label: 'Wenn ich eine Strafe bekomme', hint: '', mail: 'no_penalty_mails', push: 'no_penalty_push' },
		...(isCoach() ? [coachRow] : [])
	]);

	async function loadDevices() {
		const list = await pb.collection('push_subscriptions').getFullList<{ device: string }>({ filter: pb.filter('user = {:u}', { u: user.id }) }).catch(() => []);
		devices = list.map((d) => d.device || 'Gerät');
	}

	onMount(async () => {
		status = await pushState().catch(() => 'unsupported' as const);
		loadDevices();
	});

	async function toggle(field: keyof StaffUser, on: boolean) {
		try {
			await pb.collection('users').update(user.id, { [field]: !on });
		} catch (e) {
			showToast(errorMessage(e));
		}
	}

	async function act(fn: () => Promise<PushState>) {
		busy = true;
		try {
			status = await fn();
			await loadDevices();
		} catch (e) {
			showToast(errorMessage(e));
		} finally {
			busy = false;
		}
	}

	async function test() {
		busy = true;
		try {
			const reached = await testPush();
			showToast(reached ? 'Test-Nachricht verschickt – sie sollte gleich erscheinen.' : 'Kein Gerät erreicht.', reached ? 'info' : 'error');
		} catch (e) {
			showToast(errorMessage(e));
		} finally {
			busy = false;
		}
	}
</script>

<div class="card stack notify">
	<h3>Benachrichtigungen</h3>
	<table>
		<thead><tr><th><span class="sr-only">Benachrichtigung</span></th><th>E-Mail</th><th>Push</th></tr></thead>
		<tbody>
			{#each rows as r (r.mail)}
				<tr>
					<td>{r.label}{#if r.hint}<div class="muted small">{r.hint}</div>{/if}</td>
					<td><input type="checkbox" checked={!user[r.mail]} onchange={(e) => toggle(r.mail, e.currentTarget.checked)} aria-label={`${r.label}: E-Mail`} /></td>
					<td><input type="checkbox" checked={!user[r.push]} onchange={(e) => toggle(r.push, e.currentTarget.checked)} aria-label={`${r.label}: Push`} /></td>
				</tr>
			{/each}
		</tbody>
	</table>
	<p class="muted small" style="margin: 0">
		E-Mails an {user.email}. Push kommt auf alle Geräte, auf denen du es eingeschaltet hast{#if devices.length}: <strong>{devices.join(', ')}</strong>{:else}{' – bisher keins'}{/if}.
	</p>

	<div class="device">
		<strong class="small">Push auf diesem Gerät</strong>
		{#if status === 'loading'}
			<span class="muted small">…</span>
		{:else if status === 'on'}
			<p class="small ok">✓ Eingeschaltet.</p>
			<div class="row">
				<button class="small" disabled={busy} onclick={test}>Test-Nachricht senden</button>
				<button class="small" disabled={busy} onclick={() => act(disablePush)}>Ausschalten</button>
			</div>
		{:else if status === 'off'}
			<div><button class="small primary" disabled={busy} onclick={() => act(enablePush)}>Push auf diesem Gerät einschalten</button></div>
		{:else if status === 'ios-browser'}
			<p class="small">
				Auf dem iPhone gibt es Push nur in der App vom Home-Bildschirm: In Safari unten auf <b>Teilen</b> tippen →
				<b>„Zum Home-Bildschirm“</b>, die App dort öffnen, anmelden und hier „Push einschalten“ tippen.
			</p>
		{:else if status === 'denied'}
			<p class="small">
				Mitteilungen sind für Kabinenwart blockiert. Erlaube sie in den Einstellungen des Handys
				(iPhone: Einstellungen → Mitteilungen → Kabinenwart; Android: Einstellungen → Apps bzw. Website-Einstellungen) und lade die Seite neu.
			</p>
		{:else}
			<p class="small muted">Dieser Browser kann keine Push-Benachrichtigungen.</p>
		{/if}
	</div>
</div>

<style>
	table {
		margin: 0;
	}
	th:not(:first-child),
	td:not(:first-child) {
		width: 4rem;
		text-align: center;
	}
	td:first-child {
		text-align: left;
	}
	.device {
		border-top: 1px solid var(--line);
		padding-top: 0.6rem;
		display: grid;
		gap: 0.4rem;
	}
	.device p {
		margin: 0;
	}
	.ok {
		color: var(--ok);
	}
</style>

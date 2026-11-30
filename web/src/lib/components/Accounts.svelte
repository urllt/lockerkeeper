<script lang="ts">
	// Login accounts (coach only): invite link, approval of requests, permissions, member links.
	import { pb, errorMessage } from '../pb';
	import { auth, roleLabel } from '../auth.svelte';
	import { rowsOf } from '../checklist';
	import { formatDate } from '../format';
	import type { Member, Permission, StaffUser } from '../types';

	let { members, onChanged }: { members: Member[]; onChanged?: () => void } = $props();

	let accounts = $state<StaffUser[]>([]);
	let inviteKey = $state('');
	let error = $state('');
	let copied = $state(false);

	const inviteUrl = $derived(inviteKey ? `${location.origin}/join/${inviteKey}` : '');
	const pending = $derived(accounts.filter((a) => a.status === 'pending'));
	const approved = $derived(accounts.filter((a) => a.status !== 'pending'));
	const linkedMembers = $derived(new Set(accounts.map((a) => a.member).filter(Boolean)));
	const people = $derived(rowsOf(members));
	const memberName = (id: string) => members.find((m) => m.id === id)?.name ?? '';

	async function load() {
		try {
			const [list, invite] = await Promise.all([
				pb.collection('users').getFullList<StaffUser>({ sort: 'name,email' }),
				pb.send<{ key: string }>('/api/team-duty/invite-key', {})
			]);
			accounts = list;
			inviteKey = invite.key;
			error = '';
		} catch (e) {
			error = errorMessage(e);
		}
	}
	$effect(() => {
		load();
	});

	async function run(fn: () => Promise<unknown>) {
		try {
			await fn();
			error = '';
		} catch (e) {
			error = errorMessage(e);
		}
		await load();
		onChanged?.();
	}

	const update = (a: StaffUser, body: Record<string, unknown>) => run(() => pb.collection('users').update(a.id, body));

	function approve(a: StaffUser) {
		update(a, { status: 'approved' });
	}
	function reject(a: StaffUser) {
		if (!confirm(`Anfrage von ${a.name || a.email} ablehnen und löschen?`)) return;
		run(() => pb.collection('users').delete(a.id));
	}
	function removeAccount(a: StaffUser) {
		if (!confirm(`Zugang von ${a.name || a.email} löschen? Die Person kann sich dann nicht mehr anmelden. Der Name in der Mitgliederliste bleibt.`)) return;
		run(() => pb.collection('users').delete(a.id));
	}
	async function copy() {
		await navigator.clipboard.writeText(inviteUrl);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
	function renew() {
		if (!confirm('Neuen Einladungslink erzeugen? Der alte Link funktioniert dann nicht mehr (bestehende Konten bleiben).')) return;
		run(async () => {
			inviteKey = (await pb.send<{ key: string }>('/api/team-duty/invite-key/renew', { method: 'POST' })).key;
		});
	}
</script>

{#snippet memberSelect(a: StaffUser)}
	<select value={a.member} onchange={(e) => update(a, { member: e.currentTarget.value })} aria-label={`Mitglied für ${a.name || a.email}`}>
		<option value="">– nicht verknüpft –</option>
		{#each people as m (m.id)}
			<option value={m.id} disabled={linkedMembers.has(m.id) && m.id !== a.member}>{m.name}</option>
		{/each}
	</select>
{/snippet}

{#if error}<p class="error">⚠️ {error}</p>{/if}

{#if pending.length}
	<h2>Anfragen <span class="badge">{pending.length}</span></h2>
	<div class="card" style="overflow-x: auto">
		<table>
			<thead><tr><th>Name</th><th>E-Mail</th><th>Mitglied</th><th>Angefragt</th><th></th></tr></thead>
			<tbody>
				{#each pending as a (a.id)}
					<tr>
						<td>{a.name}</td>
						<td class="small">{a.email}</td>
						<td>{@render memberSelect(a)}</td>
						<td class="nowrap small">{formatDate(a.created)}</td>
						<td class="nowrap">
							<button class="small primary" onclick={() => approve(a)}>Freigeben</button>
							<button class="small danger" onclick={() => reject(a)}>Ablehnen</button>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="muted small">Prüfe, ob du die Person kennst, und verknüpfe sie mit ihrem Namen in der Liste.</p>
	</div>
{/if}

<h2>Einladungslink</h2>
<div class="card stack">
	<p class="muted small" style="margin: 0">
		Mit diesem Link kann sich jeder aus dem Team selbst ein Konto erstellen. Neue Konten musst du hier freigeben.
	</p>
	<div class="row">
		<input class="grow" readonly value={inviteUrl} onfocus={(e) => e.currentTarget.select()} aria-label="Einladungslink" />
		<button onclick={copy} disabled={!inviteUrl}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
		<button class="small danger" onclick={renew}>Neuen Link erzeugen</button>
	</div>
</div>

<h2>Zugänge <span class="muted small">({approved.length})</span></h2>
<div class="card" style="overflow-x: auto">
	<table>
		<thead><tr><th>Name</th><th>E-Mail</th><th>Mitglied</th><th>Berechtigung</th><th></th></tr></thead>
		<tbody>
			{#each approved as a (a.id)}
				{@const self = a.id === auth.user?.id}
				<tr>
					<td>{a.name || '–'}{#if self}<span class="muted small"> (du)</span>{/if}</td>
					<td class="small">{a.email}</td>
					<td>{#if self}{memberName(a.member) || '–'}{:else}{@render memberSelect(a)}{/if}</td>
					<td>
						{#if self}
							{roleLabel[a.role]}
						{:else}
							<select value={a.role} onchange={(e) => update(a, { role: e.currentTarget.value as Permission })} aria-label={`Berechtigung von ${a.name || a.email}`}>
								<option value="player">{roleLabel.player}</option>
								<option value="treasurer">{roleLabel.treasurer}</option>
								<option value="coach">{roleLabel.coach}</option>
							</select>
						{/if}
					</td>
					<td>{#if !self}<button class="small danger" onclick={() => removeAccount(a)} title="Zugang löschen">✕</button>{/if}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<p class="muted small">
		<strong>Spieler</strong> sehen Dienste, Termine und die ganze Kasse, können aber nichts ändern.
		<strong>Kassenwart</strong> und <strong>Trainer</strong> können alles bearbeiten; nur Trainer verwalten Zugänge.
		Deine eigene Berechtigung kann nur ein anderer Trainer ändern.
	</p>
</div>

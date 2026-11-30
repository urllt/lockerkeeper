<script lang="ts">
	// Open account requests and the team invite link (coach only).
	import { accounts, deleteAccount, renewInvite, updateAccount } from '../accounts-store.svelte';
	import { rowsOf } from '../checklist';
	import { formatDate } from '../format';
	import type { Member, StaffUser } from '../types';

	let { members }: { members: Member[] } = $props();

	let copied = $state(false);
	const inviteUrl = $derived(accounts.inviteKey ? `${location.origin}/join/${accounts.inviteKey}` : '');
	const pending = $derived(accounts.list.filter((a) => a.status === 'pending'));
	const linkedMembers = $derived(new Set(accounts.list.map((a) => a.member).filter(Boolean)));
	const people = $derived(rowsOf(members));

	function reject(a: StaffUser) {
		if (!confirm(`Anfrage von ${a.name || a.email} ablehnen und löschen?`)) return;
		deleteAccount(a);
	}
	async function copy() {
		await navigator.clipboard.writeText(inviteUrl);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
	function renew() {
		if (!confirm('Neuen Einladungslink erzeugen? Der alte Link funktioniert dann nicht mehr (bestehende Konten bleiben).')) return;
		renewInvite();
	}
</script>

{#if accounts.error}<p class="error">⚠️ {accounts.error}</p>{/if}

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
						<td>
							<select value={a.member} onchange={(e) => updateAccount(a, { member: e.currentTarget.value })} aria-label={`Mitglied für ${a.name || a.email}`}>
								<option value="">– nicht verknüpft –</option>
								{#each people as m (m.id)}
									<option value={m.id} disabled={linkedMembers.has(m.id) && m.id !== a.member}>{m.name}</option>
								{/each}
							</select>
						</td>
						<td class="nowrap small">{formatDate(a.created)}</td>
						<td class="nowrap">
							<button class="small primary" onclick={() => updateAccount(a, { status: 'approved' })}>Freigeben</button>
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

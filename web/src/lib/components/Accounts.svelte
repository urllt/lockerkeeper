<script lang="ts">
	// Open account requests and the team invite link (coach only).
	import { CircleAlert } from '@lucide/svelte';
	import { accounts, deleteAccount, renewInvite, updateAccount } from '../accounts-store.svelte';
	import { rowsOf } from '../checklist';
	import { formatDate } from '../format';
	import type { Member, Membership } from '../types';

	let { members }: { members: Member[] } = $props();

	let copied = $state(false);
	const inviteUrl = $derived(accounts.inviteKey ? `${location.origin}/join/${accounts.inviteKey}` : '');
	const pending = $derived(accounts.list.filter((a) => a.status === 'pending'));
	const linkedMembers = $derived(new Set(accounts.list.map((a) => a.member).filter(Boolean)));
	const people = $derived(rowsOf(members));

	function reject(a: Membership) {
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

{#if accounts.error}<p class="error"><CircleAlert size={16} /> {accounts.error}</p>{/if}

{#if pending.length}
	<h2>Anfragen <span class="badge">{pending.length}</span></h2>
	<div class="card" style="overflow-x: auto">
		<table class="cards">
			<thead><tr><th>Name</th><th>E-Mail</th><th>Mitglied</th><th>Angefragt</th><th><span class="sr-only">Aktionen</span></th></tr></thead>
			<tbody>
				{#each pending as a (a.id)}
					<tr>
						<td class="m-title"><strong>{a.name}</strong></td>
						<td class="small m-meta">{a.email}</td>
						<td class="m-full">
							<select value={a.member} onchange={(e) => updateAccount(a, { member: e.currentTarget.value })} aria-label={`Mitglied für ${a.name || a.email}`}>
								<option value="">– nicht verknüpft –</option>
								{#each people as m (m.id)}
									<option value={m.id} disabled={linkedMembers.has(m.id) && m.id !== a.member}>{m.name}</option>
								{/each}
							</select>
						</td>
						<td class="nowrap small m-meta">{formatDate(a.created)}</td>
						<td class="nowrap m-action m-push">
							<button class="small primary" onclick={() => updateAccount(a, { status: 'approved' })}>Freigeben</button>
							<button class="small danger" onclick={() => reject(a)}>Ablehnen</button>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<h2>Einladungslink</h2>
<div class="card stack">
	<p class="muted small" style="margin: 0">Neue Konten über diesen Link musst du hier freigeben.</p>
	<div class="row">
		<input class="grow" readonly value={inviteUrl} onfocus={(e) => e.currentTarget.select()} aria-label="Einladungslink" />
		<button onclick={copy} disabled={!inviteUrl}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
		<button class="small danger" onclick={renew}>Neuen Link erzeugen</button>
	</div>
</div>

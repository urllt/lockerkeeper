<script lang="ts">
	// Role assignment: any combination of roles per member (coach only).
	import { pb } from '../pb';
	import { act } from '../admin-store.svelte';
	import { ROLES, groupOf, rolesOf, rowsOf } from '../checklist';
	import type { Member, MemberRole } from '../types';

	let { members }: { members: Member[] } = $props();
	const people = $derived(rowsOf(members));

	function toggleRole(m: Member, role: MemberRole) {
		const current = rolesOf(m);
		const next = current.includes(role) ? current.filter((r) => r !== role) : [...current, role];
		act(() => pb.collection('members').update(m.id, { roles: next }));
	}
</script>

<div class="card" style="overflow-x: auto">
	<p class="muted small" style="margin-top: 0">
		Jede Person kann beliebig viele Rollen haben. <strong>Inaktiv</strong> = verletzt/pausiert: Name blass, zählt bei den
		offenen Diensten nicht mit. Sortierung: Spieler, Inaktive, dann Trainer, Betreuer &amp; Kassenwart – jeweils
		alphabetisch. Ohne Rolle zählt jemand als Spieler.
	</p>
	{#if people.length}
		<table>
			<thead>
				<tr>
					<th>Name</th>
					{#each ROLES as r (r.id)}<th>{r.label}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each people as m (m.id)}
					<tr>
						<td class:muted={groupOf(m) === 'inactive'}>{m.name}</td>
						{#each ROLES as r (r.id)}
							<td>
								<input type="checkbox" checked={rolesOf(m).includes(r.id)} onchange={() => toggleRole(m, r.id)}
									aria-label={`${m.name}: ${r.label}`} />
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="muted">Noch keine Mitglieder.</p>
	{/if}
</div>

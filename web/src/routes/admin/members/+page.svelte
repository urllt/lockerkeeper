<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import { GROUPS, ROLES, groupOf, roleLabels, rowsOf } from '#lib/checklist.ts';
	import type { Member, MemberRole } from '#lib/types.ts';

	const data = $derived(admin.data!);
	// Players, then inactive, then coaches / support staff / treasurer – each alphabetically.
	const groups = $derived(
		GROUPS.map((g) => ({ ...g, members: rowsOf(data.members).filter((m) => groupOf(m) === g.id) })).filter(
			(g) => g.members.length > 0
		)
	);

	let names = $state('');
	let newRoles = $state<MemberRole[]>(['player']);

	async function add(e: SubmitEvent) {
		e.preventDefault();
		// Several names at once: one per line or comma separated.
		const list = names.split(/[\n,]/).map((n) => n.trim()).filter(Boolean);
		await act(async () => {
			for (const name of list) await pb.collection('members').create({ team: data.team.id, name, roles: newRoles });
		});
		if (!admin.error) names = '';
	}

	function rename(m: Member, name: string) {
		name = name.trim();
		if (name && name !== m.name) act(() => pb.collection('members').update(m.id, { name }));
	}

	function remove(m: Member) {
		if (!confirm(`${m.name} löschen? Alle Haken von ${m.name} werden mitgelöscht. Tipp: Stattdessen in den Einstellungen die Rolle „Inaktiv“ geben.`)) return;
		act(() => pb.collection('members').delete(m.id));
	}
</script>

<form class="card stack" onsubmit={add}>
	<h3>Mitglieder hinzufügen</h3>
	<textarea class="input" rows="3" bind:value={names} placeholder="Namen, einer pro Zeile oder mit Komma getrennt"></textarea>
	<div class="row">
		<span class="small muted">Rollen:</span>
		{#each ROLES as r (r.id)}
			<label class="check small"><input type="checkbox" value={r.id} bind:group={newRoles} /> {r.label}</label>
		{/each}
	</div>
	<div><button class="primary" type="submit" disabled={!names.trim()}>Hinzufügen</button></div>
	<p class="muted small">Datenschutz: Die Namen sind für alle mit dem Team-Link sichtbar. Vorname oder Spitzname reicht.</p>
</form>

{#each groups as g (g.id)}
	<h2>{g.label} <span class="muted small">({g.members.length})</span></h2>
	<div class="card" style="overflow-x: auto">
		<table>
			<tbody>
				{#each g.members as m (m.id)}
					<tr class:inactive={g.id === 'inactive'}>
						<td style="width: 100%">
							<input value={m.name} onchange={(e) => rename(m, e.currentTarget.value)} aria-label="Name" style="width: 100%; min-width: 8rem" />
						</td>
						<td class="nowrap muted small">{roleLabels(m)}</td>
						<td><button class="small danger" onclick={() => remove(m)} title="Löschen">✕</button></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{:else}
	<p class="muted">Noch keine Mitglieder.</p>
{/each}

<p class="muted small">
	Rollen (auch mehrere pro Person) vergibst du unter „Einstellungen“. Dienste abhaken und Spieler von einzelnen
	Diensten ausschließen: Tab „Dienste“. Inaktive (verletzt, pausiert …) erscheinen
	blass und zählen bei den offenen Diensten nicht mit.
</p>

<style>
	tr.inactive input {
		color: var(--muted);
	}
</style>

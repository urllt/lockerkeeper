<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import { dutyStats } from '#lib/team-data.ts';
	import type { Member } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const stats = $derived(dutyStats(data));
	const upcomingCount = $derived.by(() => {
		const now = Date.now();
		const future = new Set(data.events.filter((e) => new Date(e.start.replace(' ', 'T')).getTime() >= now).map((e) => e.id));
		const counts = new Map<string, number>();
		for (const d of data.duties) if (future.has(d.event)) counts.set(d.member, (counts.get(d.member) ?? 0) + 1);
		return counts;
	});

	let names = $state('');

	async function add(e: SubmitEvent) {
		e.preventDefault();
		// Several names at once: one per line or comma separated.
		const list = names.split(/[\n,]/).map((n) => n.trim()).filter(Boolean);
		await act(async () => {
			for (const name of list) await pb.collection('members').create({ team: data.team.id, name, active: true });
		});
		if (!admin.error) names = '';
	}

	function rename(m: Member, name: string) {
		name = name.trim();
		if (name && name !== m.name) act(() => pb.collection('members').update(m.id, { name }));
	}

	function remove(m: Member) {
		if (!confirm(`${m.name} löschen? Alle Dienste (auch vergangene) von ${m.name} werden mitgelöscht. Tipp: Stattdessen „aktiv“ abwählen.`)) return;
		act(() => pb.collection('members').delete(m.id));
	}
</script>

<form class="card stack" onsubmit={add}>
	<h3>Mitglieder hinzufügen</h3>
	<textarea
		rows="3"
		bind:value={names}
		placeholder="Namen, einer pro Zeile oder mit Komma getrennt"
		style="font: inherit; padding: .5rem; border-radius: 8px; border: 1px solid var(--line); background: var(--card); color: var(--text)"
	></textarea>
	<div><button class="primary" type="submit" disabled={!names.trim()}>Hinzufügen</button></div>
	<p class="muted small">
		Datenschutz: Die Namen sind für alle mit dem Team-Link sichtbar. Vorname oder Spitzname reicht.
	</p>
</form>

<div class="card">
	<table>
		<thead>
			<tr>
				<th>Name</th>
				<th title="Nimmt an der automatischen Einteilung teil">Aktiv</th>
				{#each data.dutyTypes as t (t.id)}<th title={`${t.name} (vergangen)`}>{t.icon || t.name}</th>{/each}
				<th title="Kommende Dienste">geplant</th>
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each data.members as m (m.id)}
				<tr class:muted={!m.active}>
					<td>
						<input value={m.name} onchange={(e) => rename(m, e.currentTarget.value)} aria-label="Name" style="width: 100%" />
					</td>
					<td>
						<input
							type="checkbox"
							checked={m.active}
							onchange={(e) => act(() => pb.collection('members').update(m.id, { active: e.currentTarget.checked }))}
							aria-label={`${m.name} aktiv`}
						/>
					</td>
					{#each data.dutyTypes as t (t.id)}<td>{stats.get(m.id)?.get(t.id) ?? 0}</td>{/each}
					<td>{upcomingCount.get(m.id) ?? 0}</td>
					<td><button class="small danger" onclick={() => remove(m)} title="Löschen">✕</button></td>
				</tr>
			{:else}
				<tr><td colspan="99" class="muted">Noch keine Mitglieder.</td></tr>
			{/each}
		</tbody>
	</table>
	<p class="muted small">Inaktive Mitglieder (verletzt, pausiert …) werden bei der automatischen Einteilung übersprungen.</p>
</div>

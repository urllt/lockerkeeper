<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import { isExcluded, rowsOf } from '#lib/checklist.ts';
	import type { DutyType, Member } from '#lib/types.ts';

	const data = $derived(admin.data!);
	// Active members in sheet order, inactive ones at the end.
	const active = $derived(rowsOf(data.members));
	const inactive = $derived(data.members.filter((m) => !m.active).sort((a, b) => a.name.localeCompare(b.name, 'de')));
	const doneCount = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const c of data.checks) counts.set(`${c.member}|${c.duty_type}`, (counts.get(`${c.member}|${c.duty_type}`) ?? 0) + 1);
		return counts;
	});

	const roleNames = (m: Member) =>
		(m.roles ?? []).map((id) => data.roles.find((r) => r.id === id)).filter((r) => r !== undefined);

	let names = $state('');

	async function add(e: SubmitEvent) {
		e.preventDefault();
		// Several names at once: one per line or comma separated.
		const list = names.split(/[\n,]/).map((n) => n.trim()).filter(Boolean);
		let sort = Math.max(0, ...data.members.map((m) => m.sort || 0));
		await act(async () => {
			for (const name of list) await pb.collection('members').create({ team: data.team.id, name, active: true, sort: ++sort });
		});
		if (!admin.error) names = '';
	}

	function rename(m: Member, name: string) {
		name = name.trim();
		if (name && name !== m.name) act(() => pb.collection('members').update(m.id, { name }));
	}

	function setActive(m: Member, value: boolean) {
		act(() => pb.collection('members').update(m.id, { active: value }));
	}

	function toggleDuty(m: Member, t: DutyType) {
		const current = m.excluded_duty_types ?? [];
		const next = current.includes(t.id) ? current.filter((id) => id !== t.id) : [...current, t.id];
		act(() => pb.collection('members').update(m.id, { excluded_duty_types: next }));
	}

	/** Move a member up/down in the list; renumbers the order of all active members. */
	function move(m: Member, dir: -1 | 1) {
		const list = [...active];
		const i = list.findIndex((x) => x.id === m.id);
		const j = i + dir;
		if (j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j], list[i]];
		act(async () => {
			for (const [pos, x] of list.entries()) {
				if (x.sort !== pos + 1) await pb.collection('members').update(x.id, { sort: pos + 1 });
			}
		});
	}

	function remove(m: Member) {
		if (!confirm(`${m.name} löschen? Alle Haken von ${m.name} werden mitgelöscht. Tipp: Stattdessen „aktiv“ abwählen.`)) return;
		act(() => pb.collection('members').delete(m.id));
	}
</script>

<form class="card stack" onsubmit={add}>
	<h3>Mitglieder hinzufügen</h3>
	<textarea class="input" rows="3" bind:value={names} placeholder="Namen, einer pro Zeile oder mit Komma getrennt"></textarea>
	<div><button class="primary" type="submit" disabled={!names.trim()}>Hinzufügen</button></div>
	<p class="muted small">Datenschutz: Die Namen sind für alle mit dem Team-Link sichtbar. Vorname oder Spitzname reicht.</p>
</form>

{#snippet memberRow(m: Member, i: number)}
	<tr class:muted={!m.active}>
		<td>
			<input value={m.name} onchange={(e) => rename(m, e.currentTarget.value)} aria-label="Name" style="width: 100%; min-width: 7rem" />
			{#each roleNames(m) as r (r.id)}<span class="badge" style="margin: .25rem .25rem 0 0; display: inline-block">{r.icon} {r.name}</span>{/each}
		</td>
		<td>
			<input type="checkbox" checked={m.active} onchange={(e) => setActive(m, e.currentTarget.checked)} aria-label={`${m.name} aktiv`} />
		</td>
		{#each data.dutyTypes as t (t.id)}
			<td>
				<label class="check" title={isExcluded(m, t.id) ? 'ausgeschlossen' : 'macht mit'}>
					<input type="checkbox" checked={!isExcluded(m, t.id)} onchange={() => toggleDuty(m, t)} aria-label={`${m.name} macht ${t.name}`} />
					<span class="muted small">{doneCount.get(`${m.id}|${t.id}`) ?? 0}×</span>
				</label>
			</td>
		{/each}
		<td class="nowrap">
			{#if m.active}
				<button class="small" disabled={i === 0} onclick={() => move(m, -1)} title="Nach oben">↑</button>
				<button class="small" disabled={i === active.length - 1} onclick={() => move(m, 1)} title="Nach unten">↓</button>
			{/if}
			<button class="small danger" onclick={() => remove(m)} title="Löschen">✕</button>
		</td>
	</tr>
{/snippet}

<div class="card" style="overflow-x: auto">
	<table>
		<thead>
			<tr>
				<th>Name</th>
				<th title="Aktive Mitglieder erscheinen in der Dienstliste">Aktiv</th>
				{#each data.dutyTypes as t (t.id)}<th title={`Macht ${t.name} mit (Zahl = wie oft erledigt)`}>{t.icon} {t.name}</th>{/each}
				<th>Reihenfolge</th>
			</tr>
		</thead>
		<tbody>
			{#each active as m, i (m.id)}{@render memberRow(m, i)}{/each}
			{#each inactive as m, i (m.id)}{@render memberRow(m, i)}{/each}
			{#if !data.members.length}
				<tr><td colspan="99" class="muted">Noch keine Mitglieder.</td></tr>
			{/if}
		</tbody>
	</table>
	<p class="muted small">
		Häkchen bei einem Dienst = macht mit. Ohne Häkchen ist das Feld in der Dienstliste leer. Inaktive Mitglieder
		(verletzt, pausiert …) sind in der Dienstliste ausgeblendet. Rollen vergibst du unter „Einstellungen“.
	</p>
</div>

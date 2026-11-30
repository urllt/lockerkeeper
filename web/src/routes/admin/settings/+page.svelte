<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import { rowsOf } from '#lib/checklist.ts';
	import type { DutyType, Member, TeamRole } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const shareUrl = $derived(`${location.origin}/t/${data.team.public_key}`);

	let teamName = $state('');
	$effect(() => {
		teamName = data.team.name;
	});
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(shareUrl);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}

	function newKey() {
		if (!confirm('Neuen Link erzeugen? Der alte Link und alle Kalender-Abos funktionieren dann nicht mehr.')) return;
		const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
		const bytes = crypto.getRandomValues(new Uint8Array(16));
		const key = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
		act(() => pb.collection('teams').update(data.team.id, { public_key: key }));
	}

	let newType = $state({ name: '', icon: '' });
	async function addType(e: SubmitEvent) {
		e.preventDefault();
		const sort = Math.max(0, ...data.dutyTypes.map((t) => t.sort)) + 1;
		await act(() =>
			pb.collection('duty_types').create({ team: data.team.id, name: newType.name.trim(), icon: newType.icon.trim(), sort, rounds: 1 })
		);
		if (!admin.error) newType = { name: '', icon: '' };
	}

	function updateType(t: DutyType, patch: Partial<DutyType>) {
		act(() => pb.collection('duty_types').update(t.id, patch));
	}

	function removeType(t: DutyType) {
		if (!confirm(`Dienst „${t.name}“ löschen? Alle Haken für diesen Dienst werden mitgelöscht.`)) return;
		act(() => pb.collection('duty_types').delete(t.id));
	}

	// ---- Team roles ---------------------------------------------------------------
	const people = $derived(rowsOf(data.members));
	let newRole = $state({ name: '', icon: '' });

	async function addRole(e: SubmitEvent) {
		e.preventDefault();
		const sort = Math.max(0, ...data.roles.map((r) => r.sort)) + 1;
		await act(() =>
			pb.collection('team_roles').create({ team: data.team.id, name: newRole.name.trim(), icon: newRole.icon.trim(), sort })
		);
		if (!admin.error) newRole = { name: '', icon: '' };
	}

	function updateRole(r: TeamRole, patch: Partial<TeamRole>) {
		act(() => pb.collection('team_roles').update(r.id, patch));
	}

	function removeRole(r: TeamRole) {
		if (!confirm(`Rolle „${r.name}“ löschen? Sie wird bei allen Mitgliedern entfernt.`)) return;
		act(() => pb.collection('team_roles').delete(r.id));
	}

	function toggleRole(m: Member, r: TeamRole) {
		const current = m.roles ?? [];
		const next = current.includes(r.id) ? current.filter((id) => id !== r.id) : [...current, r.id];
		act(() => pb.collection('members').update(m.id, { roles: next }));
	}

	function move(t: DutyType, dir: -1 | 1) {
		const list = data.dutyTypes;
		const i = list.indexOf(t);
		const other = list[i + dir];
		if (!other) return;
		act(async () => {
			await pb.collection('duty_types').update(t.id, { sort: other.sort });
			await pb.collection('duty_types').update(other.id, { sort: t.sort === other.sort ? t.sort + dir : t.sort });
		});
	}
</script>

<h2>Team</h2>
<form
	class="card row"
	onsubmit={(e) => {
		e.preventDefault();
		act(() => pb.collection('teams').update(data.team.id, { name: teamName.trim() }));
	}}
>
	<label class="field grow">Teamname <input bind:value={teamName} required /></label>
	<button type="submit" disabled={teamName.trim() === data.team.name}>Speichern</button>
</form>

<h2>Link für das Team</h2>
<div class="card stack">
	<p class="muted small">
		Diesen Link in die WhatsApp-Gruppe schicken. Jeder mit dem Link sieht die Dienste – ohne Login.
		Suchmaschinen finden die Seite nicht.
	</p>
	<div class="row">
		<input class="grow" readonly value={shareUrl} onfocus={(e) => e.currentTarget.select()} aria-label="Team-Link" />
		<button onclick={copy}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
	</div>
	<div>
		<button class="small danger" onclick={newKey}>Neuen Link erzeugen</button>
		<span class="muted small">– falls der Link in falsche Hände geraten ist.</span>
	</div>
</div>

<h2>Dienste</h2>
<div class="card stack">
	<p class="muted small">Spalten der Dienstliste. Neue Runden startest du im Tab „Dienste“.</p>
	{#each data.dutyTypes as t, i (t.id)}
		<div class="row">
			<input value={t.icon} style="width: 3.5rem; text-align: center" aria-label="Symbol"
				onchange={(e) => updateType(t, { icon: e.currentTarget.value.trim() })} />
			<input class="grow" value={t.name} aria-label="Name"
				onchange={(e) => e.currentTarget.value.trim() && updateType(t, { name: e.currentTarget.value.trim() })} />
			<button class="small" disabled={i === 0} onclick={() => move(t, -1)} title="Nach oben">↑</button>
			<button class="small" disabled={i === data.dutyTypes.length - 1} onclick={() => move(t, 1)} title="Nach unten">↓</button>
			<button class="small danger" onclick={() => removeType(t)} title="Löschen">✕</button>
		</div>
	{/each}
	<form class="row" onsubmit={addType}>
		<input bind:value={newType.icon} placeholder="🧴" style="width: 3.5rem; text-align: center" aria-label="Symbol" />
		<input class="grow" bind:value={newType.name} placeholder="Neuer Dienst, z. B. Getränke" required aria-label="Name" />
		<button type="submit">Hinzufügen</button>
	</form>
</div>

<h2>Rollen im Team</h2>
<div class="card stack">
	<p class="muted small">Funktionen im Team, z. B. Kapitän:in oder Torwart:in. Das Symbol erscheint neben dem Namen in der Dienstliste.</p>
	{#each data.roles as r (r.id)}
		<div class="row">
			<input value={r.icon} style="width: 3.5rem; text-align: center" aria-label="Symbol"
				onchange={(e) => updateRole(r, { icon: e.currentTarget.value.trim() })} />
			<input class="grow" value={r.name} aria-label="Rollenname"
				onchange={(e) => e.currentTarget.value.trim() && updateRole(r, { name: e.currentTarget.value.trim() })} />
			<button class="small danger" onclick={() => removeRole(r)} title="Löschen">✕</button>
		</div>
	{/each}
	<form class="row" onsubmit={addRole}>
		<input bind:value={newRole.icon} placeholder="⭐" style="width: 3.5rem; text-align: center" aria-label="Symbol" />
		<input class="grow" bind:value={newRole.name} placeholder="Neue Rolle, z. B. Jugendwart:in" required aria-label="Rollenname" />
		<button type="submit">Hinzufügen</button>
	</form>
</div>

{#if data.roles.length && people.length}
	<h3 style="margin-top: 1.25rem">Rollen zuweisen</h3>
	<div class="card" style="overflow-x: auto">
		<table>
			<thead>
				<tr>
					<th>Name</th>
					{#each data.roles as r (r.id)}<th title={r.name}>{r.icon} {r.name}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each people as m (m.id)}
					<tr>
						<td>{m.name}</td>
						{#each data.roles as r (r.id)}
							<td>
								<input type="checkbox" checked={(m.roles ?? []).includes(r.id)} onchange={() => toggleRole(m, r)}
									aria-label={`${m.name} ist ${r.name}`} />
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<h2>Zugänge</h2>
<div class="card">
	<p class="muted small">
		Logins für Trainer:innen und Kassenwart:innen legt der Administrator im PocketBase-Dashboard unter
		<code>/_/</code> → Collection <code>users</code> an (Rolle und Team auswählen). Passwörter werden ebenfalls dort geändert.
	</p>
</div>

<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act, reload } from '#lib/admin-store.svelte.ts';
	import GameImport from '#lib/components/GameImport.svelte';
	import { DEFAULT_ANSWERS } from '#lib/format.ts';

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

<h2>Termine</h2>
<div class="card stack">
	<label class="field">
		Standard-Antwort bei neuen Trainings
		<select
			value={data.team.default_answer_training ?? ''}
			onchange={(e) => act(() => pb.collection('teams').update(data.team.id, { default_answer_training: e.currentTarget.value }))}
		>
			{#each DEFAULT_ANSWERS as [value, label] (value)}<option {value}>{label}</option>{/each}
		</select>
	</label>
	<p class="muted small" style="margin: 0">Gilt für neu angelegte Trainings. Einzelne Termine lassen sich beim Bearbeiten ändern.</p>
</div>

<GameImport teamId={data.team.id} onImported={reload} />

<h2>Link für das Team</h2>
<div class="card stack">
	<p class="muted small">Jeder mit diesem Link sieht Dienste und Termine, ohne Login.</p>
	<label class="check">
		<input
			type="checkbox"
			checked={!!data.team.public_fund}
			onchange={(e) => act(() => pb.collection('teams').update(data.team.id, { public_fund: e.currentTarget.checked }))}
		/>
		<span>
			Offene Beiträge und Strafen zeigen
			<span class="muted small">(Kassenstand und Buchungen bleiben privat)</span>
		</span>
	</label>
	<div class="row">
		<input class="grow" readonly value={shareUrl} onfocus={(e) => e.currentTarget.select()} aria-label="Team-Link" />
		<button onclick={copy}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
	</div>
	<div>
		<button class="small danger" onclick={newKey}>Neuen Link erzeugen</button>
		<span class="muted small">Der alte Link funktioniert dann nicht mehr.</span>
	</div>
</div>


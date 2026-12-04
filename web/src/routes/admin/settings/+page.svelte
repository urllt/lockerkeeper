<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act, reload } from '#lib/admin-store.svelte.ts';
	import GameImport from '#lib/components/GameImport.svelte';
	import { DEFAULT_ANSWERS } from '#lib/format.ts';
	import { errorMessage } from '#lib/pb.ts';
	import { teamCodeOf, teamCodeProblem } from '#lib/validation.ts';
	import FormError from '#lib/components/FormError.svelte';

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

	// Team code = the part after /t/ in the link. The coach chooses it (or a random one).
	let teamCode = $state('');
	$effect(() => {
		teamCode = data.team.public_key;
	});
	let codeError = $state('');
	const codeChanged = $derived(teamCode !== data.team.public_key);
	const codeProblem = $derived(codeChanged ? teamCodeProblem(teamCode) : null);

	async function saveCode(code: string) {
		if (!confirm(`Team-Code auf „${code}“ ändern? Der alte Link und alle Kalender-Abos funktionieren dann nicht mehr.`)) return;
		const old = data.team.public_key;
		codeError = '';
		try {
			await pb.collection('teams').update(data.team.id, { public_key: code });
		} catch (e) {
			codeError = errorMessage(e);
			return;
		}
		// "Zu meinem Team" on the start page follows the new code.
		if (localStorage.getItem('lockerkeeper:last-team') === old) localStorage.setItem('lockerkeeper:last-team', code);
		await act(async () => {});
	}

	function randomCode() {
		const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
		const bytes = crypto.getRandomValues(new Uint8Array(16));
		teamCode = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
		codeError = '';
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
		</span>
	</label>
	{#if data.team.public_fund}
		<label class="check">
			<input
				type="checkbox"
				checked={!!data.team.public_ledger}
				onchange={(e) => act(() => pb.collection('teams').update(data.team.id, { public_ledger: e.currentTarget.checked }))}
			/>
			<span>
				Auch Kassenstand und alle Buchungen zeigen
				<span class="muted small">(vorübergehend – ausschalten, sobald sich alle anmelden können)</span>
			</span>
		</label>
	{/if}
	<div class="row">
		<input class="grow" readonly value={shareUrl} onfocus={(e) => e.currentTarget.select()} aria-label="Team-Link" />
		<button onclick={copy}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
	</div>
	<form
		class="stack"
		onsubmit={(e) => {
			e.preventDefault();
			if (!codeProblem) saveCode(teamCode);
		}}
	>
		<label class="field">
			Team-Code
			<input
				bind:value={() => teamCode, (v) => ((teamCode = teamCodeOf(v)), (codeError = ''))}
				maxlength="40"
				autocomplete="off"
				spellcheck="false"
				aria-invalid={!!(codeProblem || codeError)}
			/>
		</label>
		{#if codeChanged}<p class="muted small" style="margin: 0">Neuer Link: {location.origin}/t/{teamCode || '…'}</p>{/if}
		<FormError problem={codeProblem ? { message: codeProblem } : codeError ? { message: codeError } : null} />
		<p class="muted small" style="margin: 0">
			Kleinbuchstaben, Ziffern und Bindestriche, 8–40 Zeichen. Wer den Code kennt oder errät, sieht alles auf dem Team-Link –
			also nichts zu Naheliegendes, z. B. <em>waldsee-h1-k7m2</em> statt <em>waldsee-h1</em>.
		</p>
		<div class="row">
			<button class="primary small" type="submit" disabled={!codeChanged || !!codeProblem}>Code speichern</button>
			<button class="small" type="button" onclick={randomCode}>Zufälligen Code vorschlagen</button>
			{#if codeChanged}<button class="small" type="button" onclick={() => ((teamCode = data.team.public_key), (codeError = ''))}>Zurücksetzen</button>{/if}
		</div>
		<p class="muted small" style="margin: 0">Nach dem Ändern funktionieren der alte Link und alle Kalender-Abos nicht mehr.</p>
	</form>
</div>


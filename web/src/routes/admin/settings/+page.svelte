<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';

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

<p class="muted small">Rollen, Konten und den Einladungslink verwaltet der Trainer im Tab „Mitglieder“. Die Dienst-Spalten bearbeiten Trainer und Kassenwart unten im Tab „Dienste“.</p>

<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/pb.ts';
	import { formatDateTime, kindIcon, kindLabel, toDate } from '#lib/format.ts';
	import { loadTeamData, type TeamData } from '#lib/team-data.ts';
	import { columnStatus, currentRound, indexChecks, rowsOf, roundCount } from '#lib/checklist.ts';
	import DutyMatrix from '#lib/components/DutyMatrix.svelte';
	import type { TeamEvent } from '#lib/types.ts';

	const key = $derived(page.params.key ?? '');

	let data = $state<TeamData | null>(null);
	let error = $state('');
	let loading = $state(true);
	let me = $state('');
	let tab = $state<'dienste' | 'termine'>(location.hash === '#termine' ? 'termine' : 'dienste');
	let showAllRounds = $state(false);
	let showPast = $state(false);

	$effect(() => {
		const k = key;
		loading = true;
		error = '';
		loadTeamData({ key: k })
			.then((d) => {
				data = d;
				if (d) {
					localStorage.setItem('team-duty:last-team', k);
					me = localStorage.getItem(`team-duty:me:${k}`) ?? '';
				}
			})
			.catch((e) => (error = errorMessage(e)))
			.finally(() => (loading = false));
	});

	function setTab(t: typeof tab) {
		tab = t;
		history.replaceState(history.state, '', `#${t}`);
	}

	function setMe(id: string) {
		me = id;
		if (id) localStorage.setItem(`team-duty:me:${key}`, id);
		else localStorage.removeItem(`team-duty:me:${key}`);
	}

	const rows = $derived(data ? rowsOf(data.members) : []);
	const index = $derived(indexChecks(data?.checks ?? []));
	const hasOlderRounds = $derived(data?.dutyTypes.some((t) => roundCount(t, data!.checks) > 2) ?? false);

	/** Per duty type: current round and who is still open – plain facts, no suggestion. */
	const summary = $derived(
		data
			? data.dutyTypes.map((type) => {
					const round = currentRound(type, rows, data!.checks, index);
					return { type, round, ...columnStatus({ type, round, label: '' }, rows, index) };
				})
			: []
	);

	const now = Date.now();
	const upcoming = $derived(data?.events.filter((e) => toDate(e.start).getTime() > now - 3 * 3600 * 1000) ?? []);
	const past = $derived(data?.events.filter((e) => toDate(e.start).getTime() <= now - 3 * 3600 * 1000).reverse() ?? []);

	const calendarUrl = $derived(new URL(`/api/team-duty/ical/${encodeURIComponent(key)}`, location.origin).toString());

	const shareText = $derived(
		data
			? `${data.team.name} – Dienste\n` +
					summary
						.map((s) => `${s.type.icon} ${s.type.name} (Runde ${s.round}): ${s.open.length ? 'noch offen: ' + s.open.map((m) => m.name).join(', ') : 'alle erledigt ✓'}`)
						.join('\n') +
					`\n\n${location.origin}/t/${key}`
			: ''
	);
</script>

<svelte:head>
	<title>{data ? `${data.team.name} – Dienste` : 'Team-Dienste'}</title>
</svelte:head>

{#snippet eventCard(e: TeamEvent)}
	<div class="card">
		<h3>{kindIcon[e.kind]} {e.title}</h3>
		<div class="muted small">
			{formatDateTime(e.start)} · {kindLabel[e.kind]}{#if e.kind === 'game'} · {e.home ? 'Heim' : 'Auswärts'}{/if}{#if e.location} · {e.location}{/if}
		</div>
	</div>
{/snippet}

{#if loading}
	<p class="muted">Lade …</p>
{:else if error}
	<p class="error">Fehler: {error}</p>
{:else if !data}
	<h1>Team nicht gefunden</h1>
	<p class="muted">Der Link ist ungültig oder wurde geändert. Frag deinen Trainer nach dem aktuellen Link.</p>
	<a href={resolve('/')}>Zur Startseite</a>
{:else}
	<h1>{data.team.name}</h1>

	<div class="segmented" role="tablist">
		<button role="tab" aria-selected={tab === 'dienste'} class:active={tab === 'dienste'} onclick={() => setTab('dienste')}>
			Dienste
		</button>
		<button role="tab" aria-selected={tab === 'termine'} class:active={tab === 'termine'} onclick={() => setTab('termine')}>
			Termine
		</button>
	</div>

	{#if tab === 'dienste'}
		<div class="row between" style="margin-bottom: .75rem">
			<label class="row small">
				Ich bin
				<select value={me} onchange={(ev) => setMe(ev.currentTarget.value)}>
					<option value="">– Name wählen –</option>
					{#each rows as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
				</select>
			</label>
			{#if hasOlderRounds}
				<label class="check small"><input type="checkbox" bind:checked={showAllRounds} /> alle Runden</label>
			{/if}
		</div>

		<DutyMatrix {data} {me} {showAllRounds} />

		<div class="stack" style="margin-top: 1rem">
			{#each summary as s (s.type.id)}
				<p class="small">
					<strong>{s.type.icon} {s.type.name} – Runde {s.round}:</strong>
					{#if s.open.length}
						noch offen: {s.open.map((m) => m.name).join(', ')}
					{:else}
						alle erledigt ✓
					{/if}
				</p>
			{/each}
			<p class="muted small">Leeres Feld = macht bei diesem Dienst nicht mit. „Ich bin“ wird nur auf diesem Gerät gespeichert.</p>
			<div>
				<a class="button small" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>
					Per WhatsApp teilen
				</a>
			</div>
		</div>
	{:else}
		{#if upcoming.length}
			{#each upcoming as e (e.id)}{@render eventCard(e)}{/each}
		{:else}
			<p class="muted">Keine kommenden Termine.</p>
		{/if}
		<p class="muted small">
			📅 Termine im Handy-Kalender: <a href={calendarUrl.replace(/^https?:/, 'webcal:')}>abonnieren</a> ·
			<a href={calendarUrl}>.ics herunterladen</a>
		</p>
		{#if past.length}
			<label class="check small" style="margin-top: 1rem"><input type="checkbox" bind:checked={showPast} /> vergangene Termine anzeigen</label>
			{#if showPast}
				<div style="margin-top: .75rem">{#each past.slice(0, 20) as e (e.id)}{@render eventCard(e)}{/each}</div>
			{/if}
		{/if}
	{/if}
{/if}

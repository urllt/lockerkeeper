<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/pb.ts';
	import { formatDateTime, kindLabel, toDate } from '#lib/format.ts';
	import { localTime, mapsUrl } from '#lib/events.ts';
	import { loadPublicContributions, loadTeamData, type TeamData } from '#lib/team-data.ts';
	import { contributionPayments, contributionStatus, euro } from '#lib/treasury.ts';
	import ContributionMatrix from '#lib/components/ContributionMatrix.svelte';
	import { columnStatus, currentRound, indexChecks, rowsOf } from '#lib/checklist.ts';
	import DutyMatrix from '#lib/components/DutyMatrix.svelte';
	import NextUp from '#lib/components/NextUp.svelte';
	import type { Contribution, TeamEvent, Transaction } from '#lib/types.ts';

	const key = $derived(page.params.key ?? '');

	let data = $state<TeamData | null>(null);
	let error = $state('');
	let loading = $state(true);
	let me = $state('');
	const TABS = ['dienste', 'termine', 'beitraege'] as const;
	let tab = $state<(typeof TABS)[number]>(TABS.find((t) => location.hash === `#${t}`) ?? 'dienste');
	// Contributions the treasurer marked as public (e.g. "Weihnachtsfeier"): who has paid.
	let fund = $state<{ contributions: Contribution[]; transactions: Transaction[] }>({ contributions: [], transactions: [] });
	let showPast = $state(false);

	$effect(() => {
		const k = key;
		loading = true;
		error = '';
		loadTeamData({ key: k })
			.then((d) => {
				data = d;
				if (d) {
					localStorage.setItem('lockerkeeper:last-team', k);
					me = localStorage.getItem(`lockerkeeper:me:${k}`) ?? '';
					loadPublicContributions(k)
						.then((f) => (fund = f))
						.catch(() => (fund = { contributions: [], transactions: [] }));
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
		if (id) localStorage.setItem(`lockerkeeper:me:${key}`, id);
		else localStorage.removeItem(`lockerkeeper:me:${key}`);
	}

	const rows = $derived(data ? rowsOf(data.members) : []);
	const index = $derived(indexChecks(data?.checks ?? []));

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

	const fundPayments = $derived(contributionPayments(fund.transactions));
	const fundOpen = $derived(
		data ? fund.contributions.map((c) => ({ c, ...contributionStatus(c, data!.members, fundPayments) })) : []
	);

	const calendarUrl = $derived(new URL(`/api/lockerkeeper/ical/${encodeURIComponent(key)}`, location.origin).toString());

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
	<title>{data ? `Kabinenwart – ${data.team.name}` : 'Kabinenwart'}</title>
</svelte:head>

{#snippet eventCard(e: TeamEvent)}
	<div class="card">
		<h3>{e.title}</h3>
		<div class="muted small">
			{[formatDateTime(e.start), kindLabel[e.kind]].filter(Boolean).join(' · ')}
		</div>
		<div class="small">
			{#if e.meet}Treffen <strong>{localTime(e.meet)}</strong> · {/if}Beginn <strong>{localTime(e.start)}</strong>{#if e.end} · Ende <strong>{localTime(e.end)}</strong>{/if}
		</div>
		{#if e.location}<div class="small">📍 <a href={mapsUrl(e)} target="_blank" rel="noopener">{e.location}</a></div>{/if}
		{#if e.notes}<div class="muted small" style="white-space: pre-line">{e.notes}</div>{/if}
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
		{#if fund.contributions.length}
			<button role="tab" aria-selected={tab === 'beitraege'} class:active={tab === 'beitraege'} onclick={() => setTab('beitraege')}>
				Beiträge
			</button>
		{/if}
	</div>

	{#if tab === 'dienste'}
		<NextUp {data} {me} />

		<div class="row between" style="margin-bottom: .75rem">
			<label class="row small">
				Ich bin
				<select value={me} onchange={(ev) => setMe(ev.currentTarget.value)}>
					<option value="">– Name wählen –</option>
					{#each rows as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
				</select>
			</label>
		</div>

		<DutyMatrix {data} {me} />

		<div class="stack" style="margin-top: 1rem">
			<p class="muted small">
				Leeres Feld = macht bei diesem Dienst nicht mit. Blasse Namen sind gerade inaktiv. „Ich bin“ wird nur auf diesem
				Gerät gespeichert. Abhaken können nur Trainer und Kassenwart.
			</p>
			<div>
				<a class="button small" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>
					Per WhatsApp teilen
				</a>
			</div>
		</div>
	{:else if tab === 'beitraege' && fund.contributions.length}
		<div class="fund-open">
			{#each fundOpen as x (x.c.id)}
				<div class="card">
					<h3>{x.c.name} <span class="muted small">({euro(x.c.amount)} pro Person)</span></h3>
					{#if x.open.length}
						<div class="muted small">Noch offen ({x.open.length} von {x.total}):</div>
						<p class="names">{x.open.map((m) => m.name).join(', ')}</p>
					{:else}
						<p class="names">Alle haben bezahlt ✓</p>
					{/if}
				</div>
			{/each}
		</div>

		<div class="row between" style="margin-bottom: .75rem">
			<label class="row small">
				Ich bin
				<select value={me} onchange={(ev) => setMe(ev.currentTarget.value)}>
					<option value="">– Name wählen –</option>
					{#each rows as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
				</select>
			</label>
		</div>

		<ContributionMatrix members={data.members} {me} contributions={fund.contributions} transactions={fund.transactions} editable={false} onToggle={() => {}} onToggleExempt={() => {}} />
		<p class="muted small" style="margin-top: 1rem">
			✓ = bezahlt. Leeres Feld = muss diesen Beitrag nicht zahlen. Bezahlt wird beim Kassenwart, der es hier abhakt.
		</p>
	{:else}
		{#if upcoming.length}
			{#each upcoming as e (e.id)}{@render eventCard(e)}{/each}
		{:else}
			<p class="muted">Keine kommenden Termine.</p>
		{/if}
		<p class="muted small">
			Termine im Handy-Kalender: <a href={calendarUrl.replace(/^https?:/, 'webcal:')}>abonnieren</a> ·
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

<style>
	.fund-open {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.fund-open .card {
		margin: 0;
	}
	.names {
		margin: 0.35rem 0 0;
	}
</style>

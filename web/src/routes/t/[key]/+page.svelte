<script lang="ts">
	import { MapPin } from '@lucide/svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/pb.ts';
	import { formatDate, formatDateTime, kindLabel, toDate } from '#lib/format.ts';
	import { localTime, mapsUrl, tasksOf } from '#lib/events.ts';
	import { loadPublicFund, loadTeamData, type PublicFund, type TeamData } from '#lib/team-data.ts';
	import { contributionPayments, contributionStatus, euro, isMonetary, openPerMember } from '#lib/treasury.ts';
	import ContributionMatrix from '#lib/components/ContributionMatrix.svelte';
	import { columnStatus, currentRound, indexChecks, isList, listEntries, rowsOf } from '#lib/checklist.ts';
	import DutyMatrix from '#lib/components/DutyMatrix.svelte';
	import NextUp from '#lib/components/NextUp.svelte';
	import type { TeamEvent } from '#lib/types.ts';

	const key = $derived(page.params.key ?? '');

	let data = $state<TeamData | null>(null);
	let error = $state('');
	let loading = $state(true);
	let me = $state('');
	const TABS = ['dienste', 'termine', 'kasse'] as const;
	let tab = $state<(typeof TABS)[number]>(TABS.find((t) => location.hash === `#${t}`) ?? 'dienste');
	// Open contributions and fines – only if the coach switched it on in the settings.
	const noFund: PublicFund = { enabled: false, contributions: [], transactions: [], penalties: [] };
	let fund = $state<PublicFund>(noFund);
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
					loadPublicFund(k)
						.then((f) => (fund = f))
						.catch(() => (fund = noFund));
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
					if (isList(type)) return { type, round: 0, open: listEntries(type, data!.checks, data!.members).map((x) => x.member) };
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
		data
			? fund.contributions.map((c) => ({ c, ...contributionStatus(c, data!.members, fundPayments) })).filter((x) => x.open.length)
			: []
	);
	// Per person: open money (fines + contributions) and open non-monetary fines.
	const openByMember = $derived.by(() => {
		if (!data) return [];
		const money = openPerMember(data.members, fund.penalties, fund.contributions, fund.transactions);
		const name = new Map(data.members.map((m) => [m.id, m.name]));
		const other = new Map<string, string[]>();
		for (const p of fund.penalties) if (!isMonetary(p)) other.set(p.member, [...(other.get(p.member) ?? []), p.title]);
		const ids = new Set([...[...money].filter(([, v]) => v.penalties + v.contributions > 0).map(([id]) => id), ...other.keys()]);
		return [...ids]
			.map((id) => {
				const v = money.get(id) ?? { penalties: 0, contributions: 0 };
				return { id, name: name.get(id) ?? '?', amount: v.penalties + v.contributions, other: other.get(id) ?? [] };
			})
			.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'de'));
	});
	const memberName = (id: string) => data?.members.find((m) => m.id === id)?.name ?? '?';

	const calendarUrl = $derived(new URL(`/api/lockerkeeper/ical/${encodeURIComponent(key)}`, location.origin).toString());

	const shareText = $derived(
		data
			? `${data.team.name} – Dienste\n` +
					summary
						.map((s) =>
							s.round
								? `${s.type.icon} ${s.type.name} (Runde ${s.round}): ${s.open.length ? 'noch offen: ' + s.open.map((m) => m.name).join(', ') : 'alle erledigt ✓'}`
								: `${s.type.icon} ${s.type.name}: ${s.open.length ? s.open.map((m) => m.name).join(', ') : 'niemand offen ✓'}`
						)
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
			{#if e.meet}Treffen <strong>{localTime(e.meet)}</strong>{' · '}{/if}Beginn <strong>{localTime(e.start)}</strong>{#if e.end} · Ende <strong>{localTime(e.end)}</strong>{/if}
		</div>
		{#if e.location}<div class="small pin-line"><MapPin size={14} /> <a href={mapsUrl(e)} target="_blank" rel="noopener">{e.location}</a></div>{/if}
		{#if e.notes}<div class="muted small" style="white-space: pre-line">{e.notes}</div>{/if}
		{#if tasksOf(e.id, data?.tasks ?? []).length}
			<ul class="tasks small">
				{#each tasksOf(e.id, data?.tasks ?? []) as t (t.id)}
					<li><strong>{t.name}</strong>: {#if t.member}<span class:me={t.member === me}>{memberName(t.member)}</span>{:else}<span class="muted">noch offen</span>{/if}</li>
				{/each}
			</ul>
		{/if}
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
		{#if fund.enabled}
			<button role="tab" aria-selected={tab === 'kasse'} class:active={tab === 'kasse'} onclick={() => setTab('kasse')}>
				Kasse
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
			<p class="muted small">Leeres Feld = macht bei diesem Dienst nicht mit. Abhaken können nur Trainer und Kassenwart.</p>
			<div>
				<a class="button small" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>
					Per WhatsApp teilen
				</a>
			</div>
		</div>
	{:else if tab === 'kasse' && fund.enabled}
		<div class="row between" style="margin-bottom: .75rem">
			<label class="row small">
				Ich bin
				<select value={me} onchange={(ev) => setMe(ev.currentTarget.value)}>
					<option value="">– Name wählen –</option>
					{#each rows as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
				</select>
			</label>
		</div>

		<h2>Noch offen pro Person</h2>
		<div class="card">
			{#if openByMember.length}
				<table class="open">
					<tbody>
						{#each openByMember as o (o.id)}
							<tr class:me={o.id === me}>
								<td>{o.name}</td>
								<td class="amount">{o.amount > 0 ? euro(o.amount) : ''}</td>
								<td class="muted small">{o.other.join(', ')}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p style="margin: 0">Niemand hat etwas offen.</p>
			{/if}
		</div>

		{#if fund.contributions.length}
			<h2>Beiträge</h2>
			{#if fundOpen.length}
				<div class="fund-open">
					{#each fundOpen as x (x.c.id)}
						<div class="card">
							<h3>{x.c.name} <span class="muted small">({euro(x.c.amount)} pro Person)</span></h3>
							<div class="muted small">Noch offen ({x.open.length} von {x.total}):</div>
							<p class="names">{x.open.map((m) => m.name).join(', ')}</p>
						</div>
					{/each}
				</div>
			{/if}
			<ContributionMatrix members={data.members} {me} contributions={fund.contributions} transactions={fund.transactions} editable={false} onToggle={() => {}} onToggleExempt={() => {}} />
			<p class="muted small" style="margin-top: .5rem">Leeres Feld = muss diesen Beitrag nicht zahlen.</p>
		{/if}

		<h2>Offene Strafen</h2>
		<div class="card" style="overflow-x: auto">
			{#if fund.penalties.length}
				<table class="fines">
					<thead><tr><th>Datum</th><th>Name</th><th>Strafe</th><th>Betrag</th></tr></thead>
					<tbody>
						{#each fund.penalties as p (p.id)}
							<tr class:me={p.member === me}>
								<td class="nowrap">{formatDate(p.date)}</td>
								<td>{memberName(p.member)}</td>
								<td>{p.title}</td>
								<td class:nowrap={isMonetary(p)}>{isMonetary(p) ? euro(p.amount) : p.description || 'Sachstrafe'}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p style="margin: 0">Keine offenen Strafen. Alles bezahlt.</p>
			{/if}
		</div>
		<p class="muted small">Bezahlt wird beim Kassenwart.</p>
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
	.tasks {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0.4rem 0 0;
		border-top: 1px solid var(--line);
	}
	.tasks .me {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
	}
	.pin-line {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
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
	table.open,
	table.fines {
		width: 100%;
		border-collapse: collapse;
	}
	table.open td,
	table.fines td,
	table.fines th {
		padding: 0.35rem 0.5rem;
		border-bottom: 1px solid var(--line);
		text-align: left;
	}
	table.open tr:last-child td,
	table.fines tr:last-child td {
		border-bottom: none;
	}
	table.open td.amount {
		text-align: right;
		font-weight: 600;
		white-space: nowrap;
	}
	tr.me td {
		background: var(--me);
		font-weight: 600;
	}
</style>

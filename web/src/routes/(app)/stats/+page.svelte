<script lang="ts">
	// Participation: how often each player came to trainings / games (past events of the period).
	import { CircleAlert } from '@lucide/svelte';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import { participation, percent, periodStart, type ParticipationRow } from '#lib/stats.ts';
	import { statsFilter } from '#lib/stats-filter.svelte.ts';
	import { formatDate, formatDayMonth, toDate } from '#lib/format.ts';
	import type { Attendance, EventGuest, EventKind } from '#lib/types.ts';

	const data = $derived(admin.data!);

	let attendance = $state<Attendance[]>([]);
	let guests = $state<EventGuest[]>([]);
	let loaded = $state(false);
	let error = $state('');
	// Only the answers of the chosen period, only the fields the numbers need.
	$effect(() => {
		const from = periodStart(statsFilter.period, new Date());
		const filter = from
			? pb.filter('team = {:t} && event.start >= {:from}', { t: data.team.id, from: new Date(from).toISOString().replace('T', ' ') })
			: pb.filter('team = {:t}', { t: data.team.id });
		Promise.all([
			pb.collection('attendance').getFullList<Attendance>({ filter, batch: 1000, fields: 'id,event,member,status' }),
			pb.collection('event_guests').getFullList<EventGuest>({ filter, batch: 1000 })
		])
			.then(([a, g]) => ((attendance = a), (guests = g), (error = '')))
			.catch((e) => (error = errorMessage(e)))
			.finally(() => (loaded = true));
	});

	const KINDS: Record<typeof statsFilter.kinds, { kinds: EventKind[]; label: string; noun: string }> = {
		training: { kinds: ['training'], label: 'Trainings', noun: 'Trainings' },
		game: { kinds: ['game'], label: 'Spiele', noun: 'Spiele' },
		both: { kinds: ['training', 'game'], label: 'Trainings und Spiele', noun: 'Termine' }
	};
	const kind = $derived(KINDS[statsFilter.kinds]);
	const now = Date.now();
	const stats = $derived(
		participation(data.events, data.members, attendance, guests, {
			kinds: kind.kinds,
			from: periodStart(statsFilter.period, new Date(now)),
			now
		})
	);
	const decimal = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
	const me = $derived(auth.user?.member ?? '');
	const MARK = { yes: '✓', no: '✗', maybe: '?', open: '–' } as const;
	const LABEL = { yes: 'dabei', no: 'abgesagt', maybe: 'unsicher', open: 'keine Antwort' } as const;
	const weekday = (v: string) => toDate(v).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
	/** Colour of the percentage: good / middle / low participation. */
	const level = (rate: number) => (rate >= 0.75 ? 'high' : rate >= 0.5 ? 'mid' : 'low');
	const details = (r: ParticipationRow) =>
		[`${r.yes} von ${r.events} dabei`, r.maybe && `❓ ${r.maybe}`, r.no && `👎 ${r.no}`, r.open && `${r.open} ohne Antwort`].filter(Boolean).join(' · ');
</script>

<label class="filter small">
	Art
	<select bind:value={statsFilter.kinds}>
		{#each Object.entries(KINDS) as [id, k] (id)}<option value={id}>{k.label}</option>{/each}
	</select>
</label>

{#if error}<p class="error"><CircleAlert size={16} /> {error}</p>{/if}

{#if !loaded}
	<p class="muted">Lade …</p>
{:else if !stats.events || !stats.rows.length}
	<p class="muted">Im gewählten Zeitraum gibt es noch keine {kind.noun} mit Antworten.</p>
{:else}
	<div class="kpis card">
		<div>
			<div class="muted small">Ø Beteiligung</div>
			<div class="mid">{percent(stats.average)}</div>
		</div>
		<div>
			<div class="muted small">{kind.noun}</div>
			<div class="mid">{stats.events}</div>
		</div>
		<div>
			<div class="muted small">Ø Zusagen</div>
			<div class="mid">
				{decimal(stats.yesPerEvent)}{#if stats.guestsPerEvent}<span class="plus"> +{decimal(stats.guestsPerEvent)} Gäste</span>{/if}
			</div>
		</div>
	</div>

	<h2>Pro Spieler</h2>
	<div class="scroll">
		<table class="matrix">
			<thead>
				<tr>
					<th class="pct sticky">%</th>
					<th class="name sticky">Name</th>
					{#each stats.columns as c (c.event.id)}
						<th class="ev" class:game={c.event.kind === 'game'} title={`${c.event.title} – ${formatDate(c.event.start)}`}>
							<span class="wd">{weekday(c.event.start)}</span>
							<span class="dm">{formatDayMonth(c.event.start)}</span>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each stats.rows as r (r.member.id)}
					<tr class:me={r.member.id === me}>
						<td class="pct sticky {level(r.rate)}" title={details(r)}>{Math.round(r.rate * 100)}</td>
						<td class="name sticky" title={details(r)}>{r.member.name}</td>
						{#each stats.columns as c (c.event.id)}
							{@const a = r.cells[c.event.id]}
							<td class="cell {a ?? 'none'}" title={a ? `${r.member.name}: ${LABEL[a]} – ${c.event.title}, ${formatDate(c.event.start)}` : 'noch nicht im Team'}>
								{a ? MARK[a] : ''}<span class="sr-only">{a ? LABEL[a] : 'noch nicht im Team'}</span>
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<td class="sticky total-label" colspan="2">Zusagen</td>
					{#each stats.columns as c (c.event.id)}
						<td class="total" title={c.guests ? `${c.yes} Spieler + ${c.guests} Gäste` : `${c.yes} Spieler`}>
							{c.yes}{#if c.guests}<span class="plus">+{c.guests}</span>{/if}
						</td>
					{/each}
				</tr>
			</tfoot>
		</table>
	</div>
	<p class="legend small">
		<span class="cell yes">✓</span> dabei <span class="cell no">✗</span> abgesagt <span class="cell maybe">?</span> unsicher
		<span class="cell open">–</span> keine Antwort · leer: noch nicht im Team · neueste Termine links
	</p>
	<p class="muted small">
		Gezählt werden vergangene {kind.noun} im Zeitraum – mit automatischen Antworten (Standard-Antwort, Abwesenheiten).
		Spieler, die später dazugekommen sind, nur ab ihrem Eintrag. Inaktive zählen nicht.
	</p>
{/if}

<style>
	.filter {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--muted);
		margin-bottom: 0.75rem;
	}
	/* one compact row, so the table is visible right away – also on phones */
	.kpis {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
		padding: 0.6rem 0.9rem;
		margin: 0;
	}
	.mid {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.scroll {
		position: relative; /* keeps the hidden screen-reader labels inside the scroll area */
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--card);
	}
	.matrix {
		border-collapse: separate;
		border-spacing: 0;
		font-size: 0.92rem;
	}
	th,
	td {
		padding: 0.35rem 0.45rem;
		border-bottom: 1px solid var(--line);
		text-align: center;
		white-space: nowrap;
	}
	th {
		font-weight: 600;
		font-size: 0.75rem;
		color: var(--muted);
		vertical-align: bottom;
	}
	/* % and name stay in place while swiping through the events */
	.sticky {
		position: sticky;
		background: var(--card);
		z-index: 1;
	}
	.pct {
		left: 0;
		width: 2.8rem;
		min-width: 2.8rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.name {
		left: 2.8rem;
		text-align: left;
		max-width: 9rem;
		overflow: hidden;
		text-overflow: ellipsis;
		border-right: 1px solid var(--line);
	}
	th.pct,
	th.name {
		font-size: 0.8rem;
	}
	.pct.high {
		color: var(--ok);
	}
	.pct.low {
		color: var(--danger);
	}
	.ev {
		min-width: 2.4rem;
		line-height: 1.15;
	}
	.ev .wd,
	.ev .dm {
		display: block;
	}
	.ev .wd {
		text-transform: uppercase;
		font-size: 0.65rem;
	}
	/* games stand out from trainings (same colour as on the event cards) */
	.ev.game {
		box-shadow: inset 0 3px 0 var(--game);
	}
	.cell {
		font-weight: 700;
	}
	.cell.yes {
		color: var(--ok);
	}
	.cell.no {
		color: var(--danger);
	}
	.cell.maybe,
	.cell.open {
		color: var(--muted);
	}
	.cell.none {
		background: var(--bg);
	}
	tr.me td {
		background: var(--me);
	}
	tr.me .name {
		font-weight: 700;
	}
	tfoot td {
		border-bottom: 0;
		font-weight: 600;
		font-size: 0.85rem;
	}
	.total-label {
		left: 0;
		text-align: left;
		color: var(--muted);
		border-right: 1px solid var(--line);
	}
	.plus {
		font-size: 0.7rem;
		color: var(--muted);
		margin-left: 0.1rem;
	}
	.legend {
		color: var(--muted);
		margin: 0.4rem 0 0.75rem;
	}
	.legend .cell {
		margin-left: 0.5rem;
	}
</style>

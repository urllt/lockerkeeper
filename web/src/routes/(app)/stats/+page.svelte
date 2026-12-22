<script lang="ts">
	// Participation: how often each player came to trainings / games (past events of the period).
	import { CircleAlert } from '@lucide/svelte';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import { participation, percent, periodStart, type ParticipationRow } from '#lib/stats.ts';
	import { statsFilter } from '#lib/stats-filter.svelte.ts';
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
	<div class="kpis">
		<div class="card">
			<div class="muted small">Ø Beteiligung</div>
			<div class="mid">{percent(stats.average)}</div>
		</div>
		<div class="card">
			<div class="muted small">{kind.noun}</div>
			<div class="mid">{stats.events}</div>
		</div>
		<div class="card">
			<div class="muted small">Ø Zusagen pro Termin</div>
			<div class="mid">{decimal(stats.yesPerEvent)}</div>
			{#if stats.guestsPerEvent}<div class="muted small">dazu Ø {decimal(stats.guestsPerEvent)} Gäste</div>{/if}
		</div>
	</div>

	<h2>Pro Spieler</h2>
	<div class="card list">
		{#each stats.rows as r (r.member.id)}
			<div class="row-item" class:me={r.member.id === me}>
				<div class="top">
					<span class="name">{r.member.name}</span>
					<span class="pct">{percent(r.rate)}</span>
				</div>
				<div class="bar" role="img" aria-label={`${percent(r.rate)} Beteiligung`}>
					<span style:width={percent(r.rate).replace(' ', '')}></span>
				</div>
				<div class="muted small">{details(r)}</div>
			</div>
		{/each}
	</div>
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
	.kpis {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.75rem;
	}
	.kpis .card {
		margin: 0;
	}
	.mid {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.list {
		padding: 0.25rem 1rem;
	}
	.row-item {
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--line);
	}
	.row-item:last-child {
		border-bottom: 0;
	}
	.row-item.me .name {
		font-weight: 700;
	}
	.top {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.pct {
		font-weight: 600;
		white-space: nowrap;
	}
	.bar {
		height: 0.45rem;
		margin: 0.3rem 0 0.25rem;
		border-radius: 999px;
		background: var(--line);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: color-mix(in srgb, var(--text) 75%, transparent);
	}
</style>

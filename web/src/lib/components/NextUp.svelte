<script lang="ts">
	// "Noch offen" per duty: the current round prominently, later rounds (2, 3, …) smaller
	// and greyed out, so it is easy to see who is next and who comes after that.
	// A Merkliste (e.g. "Bier offen") only shows who is on it; staff add and cross off names here.
	import { columnStatus, currentRound, indexChecks, isList, listEntries, roundCount, rowsOf } from '../checklist';
	import { formatDate } from '../format';
	import type { DutyCheck, DutyType, Member } from '../types';
	import type { TeamData } from '../team-data';

	let {
		data,
		me = '',
		editable = false,
		onListAdd,
		onListRemove
	}: {
		data: TeamData;
		me?: string;
		editable?: boolean;
		onListAdd?: (type: DutyType, memberId: string) => void;
		onListRemove?: (type: DutyType, check: DutyCheck, member: Member) => void;
	} = $props();

	const rows = $derived(rowsOf(data.members));
	/** "04.12." – when somebody was put on a Merkliste. */
	const since = (c: DutyCheck) =>
		new Date((c.done_at || c.created).replace(' ', 'T')).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
	const index = $derived(indexChecks(data.checks));
	const summary = $derived(
		[...data.dutyTypes]
			.sort((a, b) => (a.sort || 0) - (b.sort || 0))
			.map((type) => {
				if (isList(type)) return { type, rounds: [], entries: listEntries(type, data.checks, data.members) };
				const first = currentRound(type, rows, data.checks, index);
				const last = roundCount(type, data.checks);
				const rounds = [];
				for (let round = first; round <= last; round++) {
					const s = columnStatus({ type, round, label: '' }, rows, index);
					if (s.open.length || round === first) rounds.push({ round, ...s });
				}
				return { type, rounds, entries: [] };
			})
	);
</script>

<div class="next">
	{#each summary as s (s.type.id)}
		<div class="card">
			<h3>{s.type.icon} {s.type.name}</h3>
			{#if isList(s.type)}
				{@const onList = new Set(s.entries.map((x) => x.member.id))}
				<div class="label"><span class="badge list">Merkliste</span>
					{#if s.entries.length}<span class="muted small count">{s.entries.length} offen</span>{/if}
				</div>
				{#if s.entries.length}
					<ul class="entries">
						{#each s.entries as x (x.check.id)}
							<li>
								<span class="who">
									<span class="names"><span class:me={x.member.id === me}>{x.member.name}</span></span>
									<span class="muted small" title={formatDate(x.check.done_at || x.check.created)}>seit {since(x.check)}</span>
								</span>
								{#if editable}
									<button class="small" onclick={() => onListRemove?.(s.type, x.check, x.member)} title={`${x.member.name} von der Liste streichen`}
										aria-label={`${x.member.name} von der Liste streichen`}>✓ erledigt</button>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="ok">Niemand offen</p>
				{/if}
				{#if editable}
					<select
						class="add"
						aria-label={`Auf die Liste „${s.type.name}“ setzen`}
						onchange={(e) => {
							const id = e.currentTarget.value;
							e.currentTarget.value = '';
							if (id) onListAdd?.(s.type, id);
						}}
					>
						<option value="">+ Name hinzufügen</option>
						{#each rows.filter((m) => !onList.has(m.id)) as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
					</select>
				{/if}
			{/if}
			{#each s.rounds as r, i (r.round)}
				<div class="round" class:later={i > 0}>
					<div class="label">
						<span class="badge" class:current={i === 0}>Runde {r.round}</span>
						{#if r.open.length}
							<span class="muted small count">{r.open.length} / {r.total} offen</span>
						{/if}
					</div>
					{#if r.open.length}
						<p class="names">
							{#each r.open as m, j (m.id)}<span class:me={m.id === me}>{m.name}</span>{j < r.open.length - 1 ? ', ' : ''}{/each}
						</p>
					{:else}
						<p class="ok">Alle erledigt</p>
					{/if}
				</div>
			{/each}
		</div>
	{/each}
</div>

<style>
	.next {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.next .card {
		margin: 0;
		border-top: 3px solid var(--accent-fill);
	}
	.count {
		font-variant-numeric: tabular-nums;
	}
	.round + .round {
		margin-top: 0.6rem;
		padding-top: 0.6rem;
		border-top: 1px dashed var(--line);
	}
	.label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.badge {
		text-transform: uppercase;
		letter-spacing: 0.04em;
		font-size: 0.68rem;
	}
	.badge.current {
		background: var(--accent-fill);
		color: #fff;
	}
	.names {
		margin: 0.3rem 0 0;
		line-height: 1.6;
		font-size: 1.05rem;
		font-weight: 500;
	}
	/* Later rounds: smaller and greyed out – current round first. */
	.later .names {
		font-size: 0.875rem;
		font-weight: 400;
		color: var(--muted);
	}
	.names .me {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
		color: var(--text);
	}
	.badge.list {
		background: var(--accent-fill);
		color: #fff;
	}
	.entries {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.35rem;
	}
	.entries li {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: 0.5rem;
	}
	.who {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		flex-wrap: wrap;
		min-width: 0;
	}
	.entries .names {
		margin: 0;
	}
	.add {
		margin-top: 0.6rem;
		width: 100%;
	}
	.ok {
		color: var(--ok);
		margin: 0.3rem 0 0;
		font-weight: 600;
	}
</style>

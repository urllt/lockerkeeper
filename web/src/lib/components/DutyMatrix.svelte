<script lang="ts">
	// Checklist table like the team's spreadsheet: rows = players, columns = duty × round.
	import {
		GROUPS,
		cellKey,
		columnStatus,
		columnsOf,
		currentRound,
		fitColumns,
		groupOf,
		indexChecks,
		isExcluded,
		roleLabels,
		rowsOf,
		type Column
	} from '../checklist';
	import { formatDate } from '../format';
	import type { TeamData } from '../team-data';
	import type { DutyType, Member } from '../types';

	let {
		data,
		me = '',
		editable = false,
		excludeMode = false,
		pending = new Set<string>(),
		onToggle,
		onToggleExclude
	}: {
		data: TeamData;
		me?: string;
		editable?: boolean;
		excludeMode?: boolean;
		/** Cells currently being saved (cellKey) – shown dimmed. */
		pending?: Set<string>;
		onToggle?: (member: Member, col: Column) => void;
		onToggleExclude?: (member: Member, type: DutyType) => void;
	} = $props();

	const rows = $derived(rowsOf(data.members));
	const index = $derived(indexChecks(data.checks));
	const allColumns = $derived(columnsOf(data.dutyTypes, data.checks));

	// Phones: the table has to fit the screen without scrolling sideways. Round columns are narrow
	// there; if there are still too many, earlier rounds are hidden (see fitColumns) – unless
	// "alle Runden" is switched on.
	let width = $state(0);
	let nameWidth = $state(0);
	let showAll = $state(false);
	const narrow = $derived(width > 0 && width < 600);
	const COLUMN_WIDTH = { narrow: 30, wide: 46 };
	const fit = $derived(
		width && nameWidth ? Math.floor((width - nameWidth - 2) / (narrow ? COLUMN_WIDTH.narrow : COLUMN_WIDTH.wide)) : Infinity
	);
	const current = $derived(
		new Map(data.dutyTypes.map((t) => [t.id, currentRound(t, rows, data.checks, index)]))
	);
	const columns = $derived(showAll ? allColumns : fitColumns(allColumns, fit, current));
	const hidden = $derived(allColumns.filter((c) => !columns.includes(c)));
	// "Leibchen 1–3 · Trikots 1"
	const hiddenText = $derived(
		[...new Set(hidden.map((c) => c.type.id))]
			.map((id) => {
				const rounds = hidden.filter((c) => c.type.id === id).map((c) => c.round);
				const name = hidden.find((c) => c.type.id === id)!.type.name;
				const consecutive = rounds.every((r, i) => i === 0 || r === rounds[i - 1] + 1);
				return `${name} ${rounds.length > 1 && consecutive ? `${rounds[0]}–${rounds.at(-1)}` : rounds.join(', ')}`;
			})
			.join(' · ')
	);
	const tooWide = $derived(allColumns.length > fit);
	// Column groups per duty type (for the exclusion mode).
	const groups = $derived(
		data.dutyTypes
			.map((type) => ({ type, span: columns.filter((c) => c.type.id === type.id).length }))
			.filter((g) => g.span > 0)
			.sort((a, b) => columns.findIndex((c) => c.type.id === a.type.id) - columns.findIndex((c) => c.type.id === b.type.id))
	);
	const firstOfType = (col: Column, i: number) => i === 0 || columns[i - 1].type.id !== col.type.id;
	const multipleGroups = $derived(new Set(rows.map(groupOf)).size > 1);
	const groupLabel = (m: Member) => GROUPS.find((g) => g.id === groupOf(m))?.label ?? '';
	const startsGroup = (i: number) => multipleGroups && (i === 0 || groupOf(rows[i - 1]) !== groupOf(rows[i]));
	const doneText = (c: { done_at: string; checked_by: string }) =>
		`erledigt${c.done_at ? ' am ' + formatDate(c.done_at) : ''}${c.checked_by ? ' · abgehakt von ' + c.checked_by : ''}`;
</script>

<div class="scroll" class:narrow bind:clientWidth={width}>
	<table class="matrix">
		<thead>
			<tr>
				<th class="name" rowspan="2" bind:clientWidth={nameWidth}>Name</th>
				{#each groups as g (g.type.id)}
					<!-- On phones a duty with only one or two visible rounds shows just its icon. -->
					{@const short = narrow && g.span < 3 && !!g.type.icon}
					<th class="sep type-head" colspan={g.span} title={g.type.name}>
						<span class="icon">{g.type.icon}</span>{#if !short}<span class="type">{g.type.name}</span>{/if}
					</th>
				{/each}
			</tr>
			<tr class="rounds">
				{#each columns as col, i (col.label)}
					<th class:sep={firstOfType(col, i)} title={col.label}>{col.round}</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as m, i (m.id)}
				{#if startsGroup(i)}
					<tr class="group"><td class="name" colspan="99">{groupLabel(m)}</td></tr>
				{/if}
				{@const extra = roleLabels(m, ['player', 'inactive'])}
				<tr class:me={m.id === me} class:inactive={groupOf(m) === 'inactive'}>
					<td class="name" title={groupOf(m) === 'inactive' ? 'inaktiv' : undefined}>
						{m.name}{#if extra}<span class="roles">{extra}</span>{/if}
					</td>
					{#if excludeMode}
						{#each groups as g (g.type.id)}
							{@const out = isExcluded(m, g.type.id)}
							<td colspan={g.span} class="sep">
								<button
									class="pill"
									class:out
									onclick={() => onToggleExclude?.(m, g.type)}
									title={out ? `${m.name} wieder bei ${g.type.name} einplanen` : `${m.name} von ${g.type.name} ausschließen`}
								>
									{out ? (narrow ? 'raus' : 'ausgeschlossen') : narrow ? 'dabei' : 'macht mit'}
								</button>
							</td>
						{/each}
					{:else}
						{#each columns as col, i (col.label)}
							{@const c = index.get(cellKey(m.id, col.type.id, col.round))}
							{@const clickable = editable && !isExcluded(m, col.type.id)}
							<td class:sep={firstOfType(col, i)} class:hit-cell={clickable}>
								{#if isExcluded(m, col.type.id)}
									<span class="sr-only">ausgeschlossen</span>
								{:else if editable}
									<!-- The whole cell is the button – easier to hit with a thumb than the small box. -->
									<button
										class="hit"
										class:pending={pending.has(cellKey(m.id, col.type.id, col.round))}
										aria-pressed={!!c}
										aria-label={`${m.name} – ${col.label}`}
										title={c ? `${doneText(c)} – Klick zum Entfernen` : 'Als erledigt abhaken'}
										onclick={() => onToggle?.(m, col)}
									>
										<span class="tick" class:on={!!c}>{#if c}✓{/if}</span>
									</button>
								{:else}
									<span
										class="tick"
										class:on={!!c}
										role="img"
										aria-label={c ? 'erledigt' : 'offen'}
										title={c ? doneText(c) : 'offen'}
									>
										{#if c}✓{/if}
									</span>
								{/if}
							</td>
						{/each}
					{/if}
				</tr>
			{:else}
				<tr><td class="name muted" colspan="99">Noch keine aktiven Mitglieder.</td></tr>
			{/each}
		</tbody>
		{#if !excludeMode && rows.length}
			<tfoot>
				<tr>
					<!-- Phones: only the number still open per round ("5/12" doesn't fit), ✓ when done. -->
					<td class="name muted small">{narrow ? 'offen' : 'erledigt'}</td>
					{#each columns as col, i (col.label)}
						{@const s = columnStatus(col, rows, index)}
						{@const complete = s.total > 0 && s.done === s.total}
						<td class="small" class:sep={firstOfType(col, i)} class:complete title={`${s.done}/${s.total} erledigt`}>
							{narrow ? (complete ? '✓' : s.total - s.done) : `${s.done}/${s.total}`}
						</td>
					{/each}
				</tr>
			</tfoot>
		{/if}
	</table>
</div>
{#if hidden.length}
	<p class="muted small rounds-note">
		Ausgeblendet: {hiddenText}.
		<button class="link" onclick={() => (showAll = true)}>Alle Runden zeigen</button>
	</p>
{:else if showAll && tooWide}
	<p class="muted small rounds-note">
		<button class="link" onclick={() => (showAll = false)}>Nur aktuelle Runden zeigen</button>
	</p>
{/if}

<style>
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
		width: 100%;
		font-size: 0.95rem;
	}
	th,
	td {
		padding: 0.35rem 0.6rem;
		border-bottom: 1px solid var(--line);
		text-align: center;
		white-space: nowrap;
	}
	th {
		font-weight: 600;
		font-size: 0.9rem;
	}
	th .icon + .type {
		margin-left: 0.2rem;
	}
	.name {
		text-align: left;
		position: sticky;
		left: 0;
		background: var(--card);
		z-index: 1;
		min-width: 6.5rem;
		/* as narrow as the names allow – the round columns get the rest */
		width: 1%;
	}
	.roles {
		display: block;
		font-size: 0.7rem;
		font-weight: 400;
		color: var(--muted);
	}
	tr.group td {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		background: var(--bg);
		padding-top: 0.5rem;
	}
	/* Inactive: name in a lighter color, boxes dimmed (no opacity on the sticky name cell). */
	tr.inactive td.name {
		color: var(--muted); /* lighter, but still readable (WCAG AA) */
	}
	tr.inactive .tick {
		opacity: 0.4;
	}
	.sep {
		border-left: 1px solid var(--line);
	}
	tr.me td {
		background: var(--me);
		font-weight: 600;
	}
	tbody tr:last-child td {
		border-bottom: 2px solid var(--line);
	}
	tfoot td {
		border-bottom: none;
		color: var(--muted);
	}
	tfoot td.complete {
		color: var(--ok);
		font-weight: 600;
	}
	.pill {
		font-size: 0.8rem;
		padding: 0.2rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--ok);
		color: var(--ok);
		background: var(--ok-soft);
		cursor: pointer;
	}
	.pill.out {
		border-color: var(--line);
		color: var(--muted);
		background: transparent;
		text-decoration: line-through;
	}
	thead th.type-head {
		border-bottom: none;
		padding-bottom: 0;
	}
	thead tr.rounds th {
		font-weight: 500;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.rounds-note {
		margin: 0.4rem 0 0;
	}
	/* Phones: narrow round columns so the table fits the screen (see COLUMN_WIDTH). */
	.narrow th,
	.narrow td {
		padding: 0.3rem 0.2rem;
	}
	.narrow th.type-head {
		font-size: 0.75rem;
		white-space: normal;
		line-height: 1.2;
	}
	.narrow .name {
		min-width: 4.75rem;
		max-width: 6.5rem;
		padding-left: 0.4rem;
		white-space: normal;
	}
	.narrow .pill {
		padding: 0.15rem 0.45rem;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>

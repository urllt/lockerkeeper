<script lang="ts">
	// Checklist table like the team's spreadsheet: rows = players, columns = duty × round.
	import { cellKey, columnStatus, columnsOf, indexChecks, isExcluded, rowsOf, type Column } from '../checklist';
	import { formatDate } from '../format';
	import type { TeamData } from '../team-data';
	import type { DutyType, Member } from '../types';

	let {
		data,
		me = '',
		showAllRounds = false,
		editable = false,
		excludeMode = false,
		onToggle,
		onToggleExclude
	}: {
		data: TeamData;
		me?: string;
		showAllRounds?: boolean;
		editable?: boolean;
		excludeMode?: boolean;
		onToggle?: (member: Member, col: Column) => void;
		onToggleExclude?: (member: Member, type: DutyType) => void;
	} = $props();

	const rows = $derived(rowsOf(data.members));
	const index = $derived(indexChecks(data.checks));
	const columns = $derived(columnsOf(data.dutyTypes, data.checks, showAllRounds ? undefined : 2));
	// Column groups per duty type (for the exclusion mode).
	const groups = $derived(
		data.dutyTypes
			.map((type) => ({ type, span: columns.filter((c) => c.type.id === type.id).length }))
			.filter((g) => g.span > 0)
			.sort((a, b) => columns.findIndex((c) => c.type.id === a.type.id) - columns.findIndex((c) => c.type.id === b.type.id))
	);
	const firstOfType = (col: Column, i: number) => i === 0 || columns[i - 1].type.id !== col.type.id;
	const roleById = $derived(new Map(data.roles.map((r) => [r.id, r])));
	const roleIcons = (m: Member) =>
		(m.roles ?? []).map((id) => roleById.get(id)).filter((r) => r !== undefined);
	const doneText = (c: { done_at: string; checked_by: string }) =>
		`erledigt${c.done_at ? ' am ' + formatDate(c.done_at) : ''}${c.checked_by ? ' · abgehakt von ' + c.checked_by : ''}`;
</script>

<div class="scroll">
	<table class="matrix">
		<thead>
			<tr>
				<th class="name">Name</th>
				{#each columns as col, i (col.label)}
					<th class:sep={firstOfType(col, i)}>
						<span class="icon">{col.type.icon}</span>
						<span class="type">{col.type.name}</span>
						{col.round}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as m (m.id)}
				<tr class:me={m.id === me}>
					<td class="name">
						{m.name}
						{#each roleIcons(m) as r (r.id)}<span class="role" title={r.name}>{r.icon || r.name}</span>{/each}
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
									{out ? 'ausgeschlossen' : 'macht mit'}
								</button>
							</td>
						{/each}
					{:else}
						{#each columns as col, i (col.label)}
							{@const c = index.get(cellKey(m.id, col.type.id, col.round))}
							<td class:sep={firstOfType(col, i)}>
								{#if isExcluded(m, col.type.id)}
									<span class="sr-only">ausgeschlossen</span>
								{:else if editable}
									<button
										class="box"
										class:on={!!c}
										aria-pressed={!!c}
										aria-label={`${m.name} – ${col.label}`}
										title={c ? `${doneText(c)} – Klick zum Entfernen` : 'Als erledigt abhaken'}
										onclick={() => onToggle?.(m, col)}
									>
										{#if c}✓{/if}
									</button>
								{:else}
									<span
										class="box"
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
					<td class="name muted small">erledigt</td>
					{#each columns as col, i (col.label)}
						{@const s = columnStatus(col, rows, index)}
						<td class="small" class:sep={firstOfType(col, i)} class:complete={s.total > 0 && s.done === s.total}>
							{s.done}/{s.total}
						</td>
					{/each}
				</tr>
			</tfoot>
		{/if}
	</table>
</div>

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
	th .icon {
		margin-right: 0.15rem;
	}
	.name {
		text-align: left;
		position: sticky;
		left: 0;
		background: var(--card);
		z-index: 1;
		min-width: 6.5rem;
	}
	.role {
		margin-left: 0.3rem;
		font-size: 0.85rem;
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
	.box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.6rem;
		height: 1.6rem;
		border: 2px solid var(--text);
		border-radius: 6px;
		background: var(--card);
		color: var(--card);
		font-weight: 700;
		font-size: 1rem;
		line-height: 1;
		padding: 0;
	}
	.box.on {
		background: var(--text);
	}
	button.box {
		cursor: pointer;
	}
	button.box:hover {
		border-color: var(--accent);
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
	/* Phones: compact columns, duty name above the round number. */
	@media (max-width: 600px) {
		th,
		td {
			padding: 0.3rem 0.3rem;
		}
		th {
			white-space: normal;
			font-size: 0.75rem;
			line-height: 1.2;
		}
		th .type {
			display: block;
		}
		.name {
			min-width: 5.5rem;
		}
		.box {
			width: 1.45rem;
			height: 1.45rem;
		}
		.role {
			margin-left: 0.15rem;
		}
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>

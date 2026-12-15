<script lang="ts">
	// Change log: every tick and every change of members, events and settings – with who did it.
	import { CircleAlert, Clock } from '@lucide/svelte';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { roleLabel } from '#lib/auth.svelte.ts';
	import { formatDateTime } from '#lib/format.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import type { AuditEntry } from '#lib/types.ts';

	const PER_PAGE = 50;
	// Same names and order as the main tabs; each filter shows what is changed in that tab.
	const areas: { id: string; label: string; collections: string[] }[] = [
		{ id: '', label: 'Alles', collections: [] },
		{ id: 'duties', label: 'Dienste', collections: ['duty_checks', 'duty_types'] },
		{ id: 'events', label: 'Termine', collections: ['events', 'attendance', 'absences', 'event_tasks', 'event_guests'] },
		{ id: 'members', label: 'Mitglieder', collections: ['members', 'users', 'invite'] },
		{ id: 'treasury', label: 'Kasse', collections: ['transactions', 'penalties', 'penalty_types', 'contributions'] },
		{ id: 'settings', label: 'Einstellungen', collections: ['teams'] }
	];

	const data = $derived(admin.data!);

	let area = $state('');
	let actor = $state('');
	let search = $state('');
	let entries = $state<AuditEntry[]>([]);
	let page = $state(1);
	let totalPages = $state(1);
	let loading = $state(false);
	let error = $state('');
	let actors = $state<string[]>([]);
	let openId = $state('');

	function filter() {
		const parts = ['team = {:team}'];
		const params: Record<string, unknown> = { team: data.team.id, actor, search };
		const cols = areas.find((a) => a.id === area)?.collections ?? [];
		if (cols.length) parts.push(`(${cols.map((c) => `collection = "${c}"`).join(' || ')})`);
		if (actor) parts.push('actor_name = {:actor}');
		if (search.trim()) parts.push('summary ~ {:search}');
		return pb.filter(parts.join(' && '), params);
	}

	async function load(reset: boolean) {
		loading = true;
		error = '';
		try {
			const next = reset ? 1 : page + 1;
			const res = await pb.collection('audit_log').getList<AuditEntry>(next, PER_PAGE, { filter: filter(), sort: '-created,-id' });
			entries = reset ? res.items : [...entries, ...res.items];
			page = next;
			totalPages = res.totalPages;
		} catch (e) {
			error = errorMessage(e);
		} finally {
			loading = false;
		}
	}

	// Names for the person filter (everyone who appears in this team's log).
	$effect(() => {
		pb.collection('audit_log')
			.getFullList<AuditEntry>({ filter: pb.filter('team = {:t}', { t: data.team.id }), fields: 'actor_name', batch: 500 })
			.then((list) => (actors = [...new Set(list.map((x) => x.actor_name))].sort()))
			.catch(() => {});
	});

	// Reload whenever a filter changes (search with a short delay).
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		void area;
		void actor;
		void search;
		clearTimeout(timer);
		timer = setTimeout(() => load(true), search ? 300 : 0);
		return () => clearTimeout(timer);
	});

	const actionIcon = { create: '＋', update: '✎', delete: '－' } as const;
	const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(v);
	const show = (v: string) => (v === '' ? '–' : isDate(v) ? formatDateTime(v) : v);
</script>

<div class="row" style="margin-bottom: .75rem">
	<div class="segmented" role="tablist" style="margin: 0">
		{#each areas as a (a.id)}
			<button role="tab" aria-selected={area === a.id} class:active={area === a.id} onclick={() => (area = a.id)}>{a.label}</button>
		{/each}
	</div>
	<select bind:value={actor} aria-label="Person">
		<option value="">Alle Personen</option>
		{#each actors as a (a)}<option value={a}>{a}</option>{/each}
	</select>
	<input class="grow" type="search" placeholder="Suchen, z. B. Alex oder Trikots" bind:value={search} aria-label="Suchen" />
</div>

{#if error}<p class="error"><CircleAlert size={16} /> {error}</p>{/if}

<div class="card log">
	{#each entries as e (e.id)}
		<div class="entry">
			<span class="action {e.action}" title={{ create: 'hinzugefügt', update: 'geändert', delete: 'entfernt' }[e.action]}>
				{actionIcon[e.action]}
			</span>
			<div class="grow">
				<div>{e.summary}</div>
				<div class="muted small row" style="gap: .35rem">
					<Avatar size={18} />
					<span>{e.actor_name}{e.actor_role && roleLabel[e.actor_role] ? ` (${roleLabel[e.actor_role]})` : ''}</span>
					<!-- clock instead of "·": on phones the date wraps to its own line -->
					<span class="when"><Clock size={13} /> {formatDateTime(e.created)}</span>
					{#if e.changes?.length}
						<button class="link small" onclick={() => (openId = openId === e.id ? '' : e.id)}>
							{openId === e.id ? 'Details ausblenden' : 'Details'}
						</button>
					{/if}
				</div>
				{#if openId === e.id && e.changes?.length}
					<table class="changes">
						<thead><tr><th>Feld</th><th>vorher</th><th>nachher</th></tr></thead>
						<tbody>
							{#each e.changes as c (c.field)}
								<tr><td>{c.label}</td><td>{show(c.from)}</td><td>{show(c.to)}</td></tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</div>
		</div>
	{:else}
		<p class="muted">{loading ? 'Lade …' : 'Keine Einträge.'}</p>
	{/each}
</div>

{#if page < totalPages}
	<button onclick={() => load(false)} disabled={loading}>Ältere Einträge laden</button>
{/if}

<style>
	.when {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}
	.log {
		padding: 0;
	}
	.entry {
		display: flex;
		gap: 0.75rem;
		padding: 0.7rem 1rem;
		border-bottom: 1px solid var(--line);
	}
	.entry:last-child {
		border-bottom: none;
	}
	/* Long words (e-mail addresses) wrap instead of widening the page on phones. */
	.entry .grow {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.changes {
		table-layout: fixed;
	}
	.action {
		flex: none;
		width: 1.8rem;
		height: 1.8rem;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-weight: 700;
		background: var(--accent-soft);
		color: var(--accent);
	}
	.action.create {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.action.delete {
		background: color-mix(in srgb, var(--danger) 14%, transparent);
		color: var(--danger);
	}
	.link {
		border: none;
		background: none;
		color: var(--accent);
		padding: 0;
		text-decoration: underline;
	}
	.changes {
		margin-top: 0.5rem;
		font-size: 0.85rem;
	}
	.changes th,
	.changes td {
		text-align: left;
	}
	.log p {
		padding: 1rem;
		margin: 0;
	}
</style>

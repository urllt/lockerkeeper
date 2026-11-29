<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/pb.ts';
	import { formatDateTime, kindIcon, toDate } from '#lib/format.ts';
	import { dutyIndex, dutyStats, loadTeamData, type TeamData } from '#lib/team-data.ts';
	import type { TeamEvent } from '#lib/types.ts';

	const key = $derived(page.params.key ?? '');
	const meStorageKey = $derived(`team-duty:me:${key}`);

	let data = $state<TeamData | null>(null);
	let error = $state('');
	let loading = $state(true);
	let me = $state('');
	let showAllUpcoming = $state(false);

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

	function setMe(id: string) {
		me = id;
		if (id) localStorage.setItem(meStorageKey, id);
		else localStorage.removeItem(meStorageKey);
	}

	const now = new Date();
	// An event stays "upcoming" until 6 hours after it started (jerseys go home after the game).
	const isUpcoming = (e: TeamEvent) => toDate(e.start).getTime() > now.getTime() - 6 * 3600 * 1000;

	const index = $derived(data ? dutyIndex(data.duties) : new Map());
	const memberName = $derived(new Map(data?.members.map((m) => [m.id, m.name]) ?? []));
	const withDuties = $derived(
		data ? data.events.filter((e) => data!.dutyTypes.some((t) => index.has(`${e.id}|${t.id}`))) : []
	);
	const upcoming = $derived(withDuties.filter(isUpcoming));
	const past = $derived(withDuties.filter((e) => !isUpcoming(e)).reverse());
	const next = $derived(upcoming[0]);
	const myUpcoming = $derived(
		me ? upcoming.flatMap((e) => data!.dutyTypes.filter((t) => index.get(`${e.id}|${t.id}`)?.member === me).map((t) => ({ e, t }))) : []
	);
	const stats = $derived(data ? dutyStats(data) : new Map());
	const activeMembers = $derived(data?.members.filter((m) => m.active) ?? []);

	const calendarUrl = (memberId?: string) => {
		const url = new URL(`/api/team-duty/ical/${encodeURIComponent(key)}`, location.origin);
		if (memberId) url.searchParams.set('member', memberId);
		return url.toString();
	};
	const webcal = (url: string) => url.replace(/^https?:/, 'webcal:');

	function shareText(e: TeamEvent) {
		const lines = data!.dutyTypes
			.map((t) => {
				const d = index.get(`${e.id}|${t.id}`);
				return d ? `${t.icon} ${t.name}: ${memberName.get(d.member) ?? '?'}` : null;
			})
			.filter(Boolean);
		return `${data!.team.name} – ${e.title} (${formatDateTime(e.start)})\n${lines.join('\n')}\n\n${location.href}`;
	}
</script>

<svelte:head>
	<title>{data ? `${data.team.name} – Dienste` : 'Team-Dienste'}</title>
</svelte:head>

{#snippet eventCard(e: TeamEvent, highlight = false)}
	<div class="card" class:highlight>
		<div class="row between">
			<h3>{kindIcon[e.kind]} {e.title}</h3>
		</div>
		<div class="muted small">
			{formatDateTime(e.start)}{#if e.location} · {e.location}{/if}
		</div>
		{#each data!.dutyTypes as t (t.id)}
			{@const d = index.get(`${e.id}|${t.id}`)}
			{#if d}
				<div class="duty" class:done={d.status === 'done'} class:me={d.member === me}>
					<span>{t.icon} {t.name}</span>
					<span class="who">{memberName.get(d.member) ?? '?'}</span>
					{#if d.status === 'done'}<span class="badge ok">erledigt ✓</span>{/if}
				</div>
			{/if}
		{/each}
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
	<p class="muted">Wer ist mit Waschen dran?</p>

	<h2>Als Nächstes</h2>
	{#if next}
		{@render eventCard(next, true)}
		<a class="button small" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(shareText(next))}`}>
			Per WhatsApp teilen
		</a>
	{:else}
		<p class="muted">Aktuell sind keine Dienste geplant.</p>
	{/if}

	<h2>Ich bin …</h2>
	<div class="card stack">
		<select value={me} onchange={(ev) => setMe(ev.currentTarget.value)} aria-label="Ich bin">
			<option value="">– Name auswählen –</option>
			{#each activeMembers as m (m.id)}
				<option value={m.id}>{m.name}</option>
			{/each}
		</select>
		{#if me}
			{#if myUpcoming.length}
				<div>
					<strong>Deine nächsten Dienste:</strong>
					<ul>
						{#each myUpcoming as { e, t } (e.id + t.id)}
							<li>{t.icon} {t.name} – {e.title}, {formatDateTime(e.start)}</li>
						{/each}
					</ul>
				</div>
			{:else}
				<p class="muted">Du hast gerade keine Dienste. 🎉</p>
			{/if}
			<div class="row">
				<a class="button small" href={webcal(calendarUrl(me))}>📅 Meine Dienste im Kalender abonnieren</a>
			</div>
		{/if}
		<p class="muted small">
			Wird nur auf diesem Gerät gespeichert. Kalender-Link für alle Dienste:
			<a href={webcal(calendarUrl())}>abonnieren</a>
			· <a href={calendarUrl()}>.ics</a>
		</p>
	</div>

	{#if upcoming.length > 1}
		<h2>Weitere Termine</h2>
		{#each showAllUpcoming ? upcoming.slice(1) : upcoming.slice(1, 6) as e (e.id)}
			{@render eventCard(e)}
		{/each}
		{#if !showAllUpcoming && upcoming.length > 6}
			<button onclick={() => (showAllUpcoming = true)}>Alle {upcoming.length - 1} anzeigen</button>
		{/if}
	{/if}

	<details>
		<summary>Statistik – wer hat wie oft gewaschen?</summary>
		<div class="card">
			<table>
				<thead>
					<tr>
						<th>Name</th>
						{#each data.dutyTypes as t (t.id)}<th title={t.name}>{t.icon || t.name}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each activeMembers as m (m.id)}
						<tr class:me={m.id === me}>
							<td>{m.name}</td>
							{#each data.dutyTypes as t (t.id)}<td>{stats.get(m.id)?.get(t.id) ?? 0}</td>{/each}
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="muted small">Gezählt werden vergangene Termine.</p>
		</div>
	</details>

	{#if past.length}
		<details>
			<summary>Vergangene Termine</summary>
			{#each past.slice(0, 15) as e (e.id)}
				{@render eventCard(e)}
			{/each}
		</details>
	{/if}

	<footer class="small">
		<a href={resolve('/admin')}>Login für Trainer &amp; Kassenwart</a>
	</footer>
{/if}

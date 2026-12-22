<script lang="ts">
	// Public team view (secret team link, no login): Dienste, Termine (list / calendar) and – if the
	// coach switched it on – Kasse with sub-tabs. Every view has its own address:
	// /team/<code>/events, …/events/calendar, …/duties, …/fund, …/fund/penalties …
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/pb.ts';
	import { loadPublicFund, loadTeamData, type PublicFund, type TeamData } from '#lib/team-data.ts';
	import { rowsOf } from '#lib/checklist.ts';
	import { chosenMember, setChosenMember, setLastTeam } from '#lib/storage.ts';
	import DutyMatrix from '#lib/components/DutyMatrix.svelte';
	import NextUp from '#lib/components/NextUp.svelte';
	import PublicEvents from '#lib/components/public/PublicEvents.svelte';
	import PublicFundView from '#lib/components/public/PublicFund.svelte';
	import { onReturn } from '#lib/refresh.ts';
	import { goto } from '$app/navigation';
	import { auth } from '#lib/auth.svelte.ts';

	const key = $derived(page.params.key ?? '');

	let data = $state<TeamData | null>(null);
	let error = $state('');
	let loading = $state(true);
	let me = $state('');
	// Open contributions and fines – only if the coach switched it on in the settings.
	const noFund: PublicFund = { enabled: false, contributions: [], transactions: [], penalties: [], penaltyTypes: [], ledger: null, settled: null };
	let fund = $state<PublicFund>(noFund);
	let fundLoading = $state(true);

	// "fund/penalties" → tab "fund", sub-tab "penalties"
	const [tabPart = '', sub = ''] = $derived((page.params.view ?? '').split('/'));
	const tab = $derived(tabPart === 'duties' || tabPart === 'fund' ? tabPart : 'events');
	/** Address of a view of this team link, e.g. view('fund/penalties') – keeps "?preview". */
	const view = (v: string) =>
		resolve('/team/[key]/[...view]', { key, view: v }) + (page.url.searchParams.has('preview') ? '?preview' : '');

	// The bare team link (or an unknown view) shows the events – with their address in the bar.
	$effect(() => {
		if (!['duties', 'events', 'fund'].includes(tabPart)) goto(view('events'), { replaceState: true });
	});
	// Fund only if the coach switched it on – otherwise back to the events.
	$effect(() => {
		if (tab === 'fund' && data && !fundLoading && !fund.enabled) goto(view('events'), { replaceState: true });
	});

	/** `quiet`: reloading in the background (back in the app) – keep the old data on errors. */
	function load(k: string, quiet = false) {
		if (!quiet) {
			loading = true;
			error = '';
		}
		loadTeamData({ key: k })
			.then((d) => {
				data = d;
				// Logged in to this team: the login area (Termine) – unless somebody chose
				// "Öffentliche Ansicht" in the app (?preview) to see what the team link shows.
				if (d && !quiet && auth.user?.team === d.team.id && !page.url.searchParams.has('preview')) {
					goto(resolve('/(app)/events/[[view=eventview]]', {}), { replaceState: true });
					return;
				}
				if (d) {
					setLastTeam(k);
					if (!quiet) me = chosenMember(k);
					loadPublicFund(k)
						.then((f) => (fund = f))
						.catch(() => (fund = noFund))
						.finally(() => (fundLoading = false));
				}
			})
			.catch((e) => {
				if (!quiet) error = errorMessage(e);
			})
			.finally(() => (loading = false));
	}

	$effect(() => load(key));
	$effect(() => onReturn(() => load(key, true)));

	function setMe(id: string) {
		me = id;
		setChosenMember(key, id);
	}

	const rows = $derived(data ? rowsOf(data.members) : []);
	const memberName = (id: string) => data?.members.find((m) => m.id === id)?.name ?? '?';
</script>

<svelte:head>
	<title>{data ? `Kabinenwart – ${data.team.name}` : 'Kabinenwart'}</title>
</svelte:head>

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

	<nav class="tabs">
		<a href={view('duties')} class:active={tab === 'duties'} data-sveltekit-noscroll>Dienste</a>
		<a href={view('events')} class:active={tab === 'events'} data-sveltekit-noscroll>Termine</a>
		{#if fund.enabled}<a href={view('fund')} class:active={tab === 'fund'} data-sveltekit-noscroll>Kasse</a>{/if}
	</nav>
	<h2 class="sr-only">{{ duties: 'Dienste', events: 'Termine', fund: 'Kasse' }[tab]}</h2>

	{#if tab === 'duties'}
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

	{:else if tab === 'fund'}
		<PublicFundView {data} {fund} {me} {sub} {view} onMe={setMe} {memberName} />
	{:else}
		<PublicEvents {data} {me} {sub} {view} teamKey={key} {memberName} />
	{/if}
{/if}

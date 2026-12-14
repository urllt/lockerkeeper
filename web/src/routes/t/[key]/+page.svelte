<script lang="ts">
	// Public team view (secret team link, no login): Dienste, Termine (list / calendar) and – if the
	// coach switched it on – Kasse with sub-tabs. Tabs live in the URL hash (#kasse/strafen).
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

	// "#kasse/strafen" → tab "kasse", sub-tab "strafen"
	let hash = $state(location.hash);
	const [tabPart, sub = ''] = $derived(hash.replace(/^#/, '').split('/'));
	// Termine first (no hash), like the login area.
	const tab = $derived(tabPart === 'dienste' || (tabPart === 'kasse' && fund.enabled) ? tabPart : 'termine');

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
				// "Öffentliche Ansicht" in the app (?ansicht) to see what the team link shows.
				if (d && !quiet && auth.user?.team === d.team.id && !page.url.searchParams.has('ansicht')) {
					goto(resolve('/admin/events'), { replaceState: true });
					return;
				}
				if (d) {
					setLastTeam(k);
					if (!quiet) me = chosenMember(k);
					loadPublicFund(k)
						.then((f) => (fund = f))
						.catch(() => (fund = noFund));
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

<svelte:window onhashchange={() => (hash = location.hash)} />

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
		<a href="#dienste" class:active={tab === 'dienste'}>Dienste</a>
		<a href="#termine" class:active={tab === 'termine'}>Termine</a>
		{#if fund.enabled}<a href="#kasse" class:active={tab === 'kasse'}>Kasse</a>{/if}
	</nav>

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

	{:else if tab === 'kasse'}
		<PublicFundView {data} {fund} {me} {sub} onMe={setMe} {memberName} />
	{:else}
		<PublicEvents {data} {me} {sub} teamKey={key} {memberName} />
	{/if}
{/if}

<script lang="ts">
	// Absences / injuries of the whole team. Members enter their own, the coach for anybody;
	// only the person and the coach can change them. Kind (Verletzt/Krank) and note of other
	// people's absences only reach the Trainer and Betreuer – everybody else gets kind ''. Upcoming events in the period get an
	// automatic "no" (done by the server).
	import { pb, errorMessage } from '../pb';
	import { showToast } from '../toast.svelte';
	import { rowsOf } from '../checklist';
	import { formatDate, todayInput } from '../format';
	import { absenceProblem } from '../validation';
	import FormError from './FormError.svelte';
	import type { Absence, AbsenceKind, Member } from '../types';

	let {
		teamId,
		members,
		me,
		isCoach,
		onChanged
	}: { teamId: string; members: Member[]; me: string; isCoach: boolean; onChanged: () => void } = $props();

	const KIND: Record<AbsenceKind, string> = { away: 'Urlaub', injured: 'Verletzt', sick: 'Krank', other: 'Sonstiges' };

	let list = $state<Absence[]>([]);
	let editing = $state<Absence | null>(null);
	let showForm = $state(false);
	let showPast = $state(false);
	let busy = $state(false);
	let serverError = $state('');
	const empty = () => ({ member: me, kind: 'away' as AbsenceKind, from: todayInput(), to: todayInput(), note: '' });
	let form = $state(empty());

	const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '?';
	const today = todayInput();
	const current = $derived(list.filter((a) => a.to.slice(0, 10) >= today));
	const past = $derived(list.filter((a) => a.to.slice(0, 10) < today).reverse());
	const canEdit = (a: Absence) => isCoach || a.member === me;

	// Wrong input: shown under the fields, same look as in the event form.
	const problem = $derived(absenceProblem(form, list, editing?.id ?? null, nameOf(form.member)));

	async function load() {
		try {
			list = await pb.collection('absences').getFullList<Absence>({ filter: pb.filter('team = {:t}', { t: teamId }), sort: 'from' });
		} catch (e) {
			showToast(errorMessage(e));
		}
	}
	$effect(() => {
		void teamId;
		load();
	});

	function startNew() {
		if (!me && !isCoach) return showToast('Dein Login ist noch mit keinem Namen in der Mitgliederliste verknüpft – frag deinen Trainer.');
		editing = null;
		form = empty();
		serverError = '';
		showForm = true;
	}
	function startEdit(a: Absence) {
		editing = a;
		form = { member: a.member, kind: a.kind || 'other', from: a.from.slice(0, 10), to: a.to.slice(0, 10), note: a.note };
		serverError = '';
		showForm = true;
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		serverError = '';
		if (problem) return;
		busy = true;
		const body = {
			team: teamId,
			member: isCoach ? form.member : me,
			kind: form.kind,
			from: `${form.from} 00:00:00.000Z`,
			to: `${form.to} 00:00:00.000Z`,
			note: form.note.trim()
		};
		try {
			if (editing) await pb.collection('absences').update(editing.id, body);
			else await pb.collection('absences').create(body);
			showForm = false;
			await load();
			onChanged();
		} catch (err) {
			serverError = errorMessage(err);
		} finally {
			busy = false;
		}
	}

	async function remove(a: Absence) {
		if (!confirm('Abwesenheit löschen? Die automatischen Absagen für kommende Termine werden zurückgesetzt.')) return;
		try {
			await pb.collection('absences').delete(a.id);
			await load();
			onChanged();
		} catch (err) {
			showToast(errorMessage(err));
		}
	}
</script>

<div class="card stack absences">
	<div class="row between">
		<strong>Abwesenheiten & Verletzungen</strong>
		{#if !showForm}<button class="small primary" onclick={startNew}>+ Abwesenheit eintragen</button>{/if}
	</div>

	{#if showForm}
		<form class="stack entry" onsubmit={save}>
			<strong class="small">{editing ? 'Abwesenheit bearbeiten' : 'Neue Abwesenheit'}</strong>
			<div class="form-grid">
				{#if isCoach}
					<label class="field">
						Wer
						<select bind:value={form.member} required>
							<option value="" disabled>– wählen –</option>
							{#each rowsOf(members) as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
						</select>
					</label>
				{/if}
				<label class="field">
					Art
					<select bind:value={form.kind}>
						{#each Object.entries(KIND) as [value, label] (value)}<option {value}>{label}</option>{/each}
					</select>
				</label>
				<label class="field">von <input type="date" bind:value={form.from} required aria-invalid={problem?.field === 'from'} /></label>
				<label class="field">Bis einschließlich <input type="date" bind:value={form.to} required aria-invalid={problem?.field === 'to'} /></label>
				<label class="field" style="grid-column: 1 / -1">
					Notiz (optional)
					<input bind:value={form.note} maxlength="300" placeholder="z. B. Bänderriss, ca. 4 Wochen Pause" />
				</label>
			</div>
			<p class="muted small" style="margin: 0">Für alle Termine in diesem Zeitraum wird automatisch abgesagt.</p>
			<FormError problem={problem ?? (serverError ? { message: serverError } : null)} />
			<div class="row">
				<button class="primary small" type="submit" disabled={busy || !!problem}>Speichern</button>
				<button class="small" type="button" onclick={() => (showForm = false)}>Abbrechen</button>
			</div>
		</form>
	{/if}

	{#snippet line(a: Absence)}
		<div class="row between line" class:mine={a.member === me}>
			<span>
				<strong>{nameOf(a.member)}</strong> · {a.kind ? KIND[a.kind] : 'Abwesend'}
				<span class="muted small">· {formatDate(a.from)} – {formatDate(a.to)}</span>
				{#if a.note}<div class="muted small">{a.note}</div>{/if}
			</span>
			{#if canEdit(a)}
				<span class="row" style="gap: .3rem">
					<button class="small" onclick={() => startEdit(a)}>Bearbeiten</button>
					<button class="small danger" onclick={() => remove(a)} title="Löschen">✕</button>
				</span>
			{/if}
		</div>
	{/snippet}

	{#each current as a (a.id)}
		{@render line(a)}
	{:else}
		<p class="muted small" style="margin: 0">Keine aktuellen Abwesenheiten.</p>
	{/each}

	{#if past.length}
		<label class="check small"><input type="checkbox" bind:checked={showPast} /> vergangene anzeigen ({past.length})</label>
		{#if showPast}
			<div class="past">{#each past as a (a.id)}{@render line(a)}{/each}</div>
		{/if}
	{/if}

	<p class="muted small" style="margin: 0">
		Alle im Team sehen die Abwesenheiten. Ändern oder löschen können sie nur die Person selbst und der Trainer.
	</p>
</div>

<style>
	.entry {
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: 10px;
	}
	.line {
		padding: 0.45rem 0;
		border-top: 1px solid var(--line);
	}
	.line.mine {
		background: var(--accent-soft);
		margin: 0 -0.5rem;
		padding: 0.45rem 0.5rem;
		border-radius: 6px;
	}
	.past {
		opacity: 0.75;
	}
</style>

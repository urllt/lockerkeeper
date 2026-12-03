<script lang="ts">
	// Absences / injuries: members enter their own, the coach for anybody.
	// Upcoming events in the period get an automatic "no" (done by the server).
	import { pb, errorMessage } from '../pb';
	import { showToast } from '../toast.svelte';
	import { rowsOf } from '../checklist';
	import { formatDate, todayInput } from '../format';
	import type { Absence, AbsenceKind, Member } from '../types';

	let {
		teamId,
		members,
		me,
		isCoach,
		onChanged
	}: { teamId: string; members: Member[]; me: string; isCoach: boolean; onChanged: () => void } = $props();

	const KIND: Record<AbsenceKind, string> = { away: '✈️ Urlaub / abwesend', injured: '🤕 Verletzt', sick: '🤒 Krank', other: '📌 Sonstiges' };

	let list = $state<Absence[]>([]);
	let editing = $state<Absence | null>(null);
	let showForm = $state(false);
	let busy = $state(false);
	const empty = () => ({ member: me, kind: 'away' as AbsenceKind, from: todayInput(), to: todayInput(), note: '' });
	let form = $state(empty());

	const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '?';
	const today = todayInput();
	// Current and upcoming absences (the server only returns what you may see).
	const visible = $derived(list.filter((a) => a.to.slice(0, 10) >= today));
	const canEdit = (a: Absence) => isCoach || a.member === me;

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
		showForm = true;
	}
	function startEdit(a: Absence) {
		editing = a;
		form = { member: a.member, kind: a.kind, from: a.from.slice(0, 10), to: a.to.slice(0, 10), note: a.note };
		showForm = true;
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (form.to < form.from) return showToast('„Bis“ darf nicht vor „von“ liegen.');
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
			showToast(errorMessage(err));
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
		<strong>🗓️ Abwesenheiten & Verletzungen</strong>
		{#if !showForm}<button class="small" onclick={startNew}>+ Abwesenheit eintragen</button>{/if}
	</div>

	{#if showForm}
		<form class="stack" onsubmit={save}>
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
				<label class="field">von <input type="date" bind:value={form.from} required /></label>
				<label class="field">bis einschließlich <input type="date" bind:value={form.to} min={form.from} required /></label>
				<label class="field" style="grid-column: 1 / -1">
					Notiz (optional)
					<input bind:value={form.note} maxlength="300" placeholder="z. B. Bänderriss, ca. 4 Wochen Pause" />
				</label>
			</div>
			<p class="muted small" style="margin: 0">
				Für alle Termine in diesem Zeitraum wird automatisch abgesagt. Die Abwesenheit sehen nur du, Trainer und Betreuer.
			</p>
			<div class="row">
				<button class="primary small" type="submit" disabled={busy}>Speichern</button>
				<button class="small" type="button" onclick={() => (showForm = false)}>Abbrechen</button>
			</div>
		</form>
	{/if}

	{#each visible as a (a.id)}
		<div class="row between line">
			<span>
				<strong>{nameOf(a.member)}</strong> · {KIND[a.kind]}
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
	{:else}
		{#if !showForm}<p class="muted small" style="margin: 0">Keine aktuellen Abwesenheiten.</p>{/if}
	{/each}
</div>

<style>
	.absences {
		margin-bottom: 1rem;
	}
	.line {
		padding: 0.45rem 0;
		border-top: 1px solid var(--line);
	}
</style>

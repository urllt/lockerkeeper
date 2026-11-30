<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import { auth, isCoach, roleLabel } from '#lib/auth.svelte.ts';
	import { accounts, deleteAccount, loadAccounts, updateAccount } from '#lib/accounts-store.svelte.ts';
	import Accounts from '#lib/components/Accounts.svelte';
	import { GROUPS, ROLES, groupOf, rolesOf, rowsOf } from '#lib/checklist.ts';
	import type { Member, MemberRole, Permission, StaffUser } from '#lib/types.ts';

	const data = $derived(admin.data!);
	// Players, then inactive, then coaches / support staff / treasurer – each alphabetically.
	const groups = $derived(
		GROUPS.map((g) => ({ ...g, members: rowsOf(data.members).filter((m) => groupOf(m) === g.id) })).filter(
			(g) => g.members.length > 0
		)
	);

	// ---- Accounts (coach only) ------------------------------------------------------------
	$effect(() => {
		if (isCoach()) loadAccounts();
	});
	const approved = $derived(accounts.list.filter((a) => a.status === 'approved'));
	const accountOf = $derived(new Map(approved.filter((a) => a.member).map((a) => [a.member, a])));
	const unlinked = $derived(approved.filter((a) => !a.member || !data.members.some((m) => m.id === a.member)));
	const linkedMembers = $derived(new Set(accounts.list.map((a) => a.member).filter(Boolean)));
	const columns = $derived(ROLES.length + 2 + (isCoach() ? 1 : 0));

	function unlink(a: StaffUser) {
		if (!confirm(`Zugang von ${a.email} vom Namen lösen? Der Zugang bleibt bestehen und erscheint unten bei „Ohne Namen“.`)) return;
		updateAccount(a, { member: '' });
	}
	function removeAccess(a: StaffUser) {
		if (!confirm(`Zugang von ${a.name || a.email} löschen? Die Person kann sich dann nicht mehr anmelden. Der Name in der Liste bleibt.`)) return;
		deleteAccount(a);
	}

	// ---- Members ----------------------------------------------------------------------------
	let names = $state('');
	let newRoles = $state<MemberRole[]>(['player']);

	async function add(e: SubmitEvent) {
		e.preventDefault();
		// Several names at once: one per line or comma separated.
		const list = names.split(/[\n,]/).map((n) => n.trim()).filter(Boolean);
		await act(async () => {
			for (const name of list) await pb.collection('members').create({ team: data.team.id, name, roles: newRoles });
		});
		if (!admin.error) names = '';
	}

	function rename(m: Member, name: string) {
		name = name.trim();
		if (name && name !== m.name) act(() => pb.collection('members').update(m.id, { name }));
	}

	/** Roles: any combination per member – only the coach changes them. */
	function toggleRole(m: Member, role: MemberRole) {
		const current = rolesOf(m);
		const next = current.includes(role) ? current.filter((r) => r !== role) : [...current, role];
		act(() => pb.collection('members').update(m.id, { roles: next }));
	}

	function remove(m: Member) {
		if (!confirm(`${m.name} löschen? Alle Haken von ${m.name} werden mitgelöscht. Tipp: Stattdessen die Rolle „Inaktiv“ geben.`)) return;
		act(() => pb.collection('members').delete(m.id));
	}
</script>

{#snippet access(a: StaffUser)}
	{@const self = a.id === auth.user?.id}
	<div class="access">
		<span class="mail" title={a.email}>{a.email}</span>
		{#if self}
			<span class="small">{roleLabel[a.role]} (du)</span>
		{:else}
			<select value={a.role} onchange={(e) => updateAccount(a, { role: e.currentTarget.value as Permission })} aria-label={`Berechtigung von ${a.name || a.email}`}>
				<option value="player">{roleLabel.player}</option>
				<option value="treasurer">{roleLabel.treasurer}</option>
				<option value="coach">{roleLabel.coach}</option>
			</select>
			<span class="actions">
				{#if a.member}<button class="link small" onclick={() => unlink(a)}>lösen</button>{/if}
				<button class="link small danger-link" onclick={() => removeAccess(a)}>Zugang löschen</button>
			</span>
		{/if}
	</div>
{/snippet}

{#if isCoach()}
	<Accounts members={data.members} />
{/if}

<h2>Mitglieder</h2>
<form class="card stack" onsubmit={add}>
	<h3>Mitglieder hinzufügen</h3>
	<textarea class="input" rows="3" bind:value={names} placeholder="Namen, einer pro Zeile oder mit Komma getrennt"></textarea>
	<div class="row">
		<span class="small muted">Rollen:</span>
		{#each ROLES as r (r.id)}
			<label class="check small"><input type="checkbox" value={r.id} bind:group={newRoles} /> {r.label}</label>
		{/each}
	</div>
	<div><button class="primary" type="submit" disabled={!names.trim()}>Hinzufügen</button></div>
	<p class="muted small">Datenschutz: Die Namen sind für alle mit dem Team-Link sichtbar. Vorname oder Spitzname reicht.</p>
</form>

{#if groups.length || unlinked.length}
	<div class="card" style="overflow-x: auto">
		<table class="members">
			<thead>
				<tr>
					<th>Name</th>
					{#each ROLES as r (r.id)}<th>{r.label}</th>{/each}
					{#if isCoach()}<th class="left">Zugang</th>{/if}
					<th></th>
				</tr>
			</thead>
			<tbody>
				{#each groups as g (g.id)}
					<tr class="group">
						<td colspan={columns}>{g.label} <span class="count">({g.members.length})</span></td>
					</tr>
					{#each g.members as m (m.id)}
						{@const a = accountOf.get(m.id)}
						<tr class:inactive={g.id === 'inactive'}>
							<td class="name">
								<input value={m.name} onchange={(e) => rename(m, e.currentTarget.value)} aria-label="Name" />
							</td>
							{#each ROLES as r (r.id)}
								<td>
									<input
										type="checkbox"
										checked={rolesOf(m).includes(r.id)}
										disabled={!isCoach()}
										onchange={() => toggleRole(m, r.id)}
										aria-label={`${m.name}: ${r.label}`}
									/>
								</td>
							{/each}
							{#if isCoach()}
								<td class="left">{#if a}{@render access(a)}{:else}<span class="muted small">kein Zugang</span>{/if}</td>
							{/if}
							<td><button class="small danger" onclick={() => remove(m)} title="Mitglied löschen">✕</button></td>
						</tr>
					{/each}
				{/each}

				{#if isCoach() && unlinked.length}
					<tr class="group">
						<td colspan={columns}>Zugänge ohne Namen in der Liste <span class="count">({unlinked.length})</span></td>
					</tr>
					{#each unlinked as a (a.id)}
						<tr>
							<td class="name">
								{#if a.id === auth.user?.id}
									<span>{a.name || '–'}</span>
								{:else}
									<select value="" onchange={(e) => updateAccount(a, { member: e.currentTarget.value })} aria-label={`Namen für ${a.name || a.email} wählen`}>
										<option value="">{a.name || a.email} – mit Namen verknüpfen …</option>
										{#each rowsOf(data.members) as m (m.id)}
											<option value={m.id} disabled={linkedMembers.has(m.id)}>{m.name}</option>
										{/each}
									</select>
								{/if}
							</td>
							<td colspan={ROLES.length}></td>
							<td class="left">{@render access(a)}</td>
							<td></td>
						</tr>
					{/each}
				{/if}
			</tbody>
		</table>
	</div>
{:else}
	<p class="muted">Noch keine Mitglieder.</p>
{/if}

<p class="muted small">
	Jede Person kann beliebig viele Rollen haben{isCoach() ? '' : ' (ändern kann sie nur der Trainer)'}. <strong>Inaktiv</strong> =
	verletzt/pausiert: Name blass, zählt bei den offenen Diensten nicht mit. Ohne Rolle zählt jemand als Spieler.
	{#if isCoach()}
		<br /><strong>Zugang</strong> = Login für die App. <strong>Spieler</strong> sehen Dienste, Termine und die ganze Kasse,
		können aber nichts ändern. <strong>Kassenwart</strong> und <strong>Trainer</strong> können alles bearbeiten; nur
		Trainer verwalten Zugänge. Deine eigene Berechtigung kann nur ein anderer Trainer ändern.
	{/if}
</p>

<style>
	.members td.name {
		width: 100%;
		text-align: left;
	}
	.members td.name input,
	.members td.name select {
		width: 100%;
		min-width: 8rem;
	}
	.members .left {
		text-align: left;
	}
	.access {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 11rem;
	}
	.access .mail {
		font-size: 0.8rem;
		color: var(--muted);
		max-width: 14rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.access select {
		padding: 0.25rem 0.4rem;
		font-size: 0.875rem;
	}
	.access .actions {
		display: flex;
		gap: 0.6rem;
	}
	.danger-link {
		color: var(--danger) !important;
	}
	tr.group td {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		background: var(--bg);
		padding-top: 0.6rem;
		text-align: left;
	}
	tr.group .count {
		font-weight: 400;
	}
	tr.inactive td.name input {
		color: var(--muted);
	}
</style>

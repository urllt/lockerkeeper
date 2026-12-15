<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import { auth, isCoach } from '#lib/auth.svelte.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { accounts, deleteAccount, loadAccounts, updateAccount } from '#lib/accounts-store.svelte.ts';
	import Accounts from '#lib/components/Accounts.svelte';
	import { GROUPS, ROLES, groupOf, rolesOf, rowsOf } from '#lib/checklist.ts';
	import type { Member, MemberRole, Membership } from '#lib/types.ts';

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
	const columns = $derived(ROLES.length + 2);

	function removeAccess(a: Membership) {
		if (!confirm(`Zugang von ${a.name || a.email} zu diesem Team entfernen? Die Person kann dieses Team dann nicht mehr öffnen (andere Teams und ihr Konto bleiben). Der Name in der Liste bleibt.`)) return;
		deleteAccount(a);
	}

	// ---- Members ----------------------------------------------------------------------------
	let names = $state('');
	const nameKey = (name: string) => name.trim().toLocaleLowerCase('de');
	let newRoles = $state<MemberRole[]>(['player']);

	async function add(e: SubmitEvent) {
		e.preventDefault();
		// Several names at once: one per line or comma separated.
		// Names that are already in the list are skipped – two identical names can't be told apart.
		const taken = new Set(data.members.map((m) => nameKey(m.name)));
		const list: string[] = [];
		const skipped: string[] = [];
		for (const name of names.split(/[\n,]/).map((n) => n.trim()).filter(Boolean)) {
			if (taken.has(nameKey(name))) {
				skipped.push(name);
				continue;
			}
			taken.add(nameKey(name));
			list.push(name);
		}
		const ok = await act(async () => {
			for (const name of list) await pb.collection('members').create({ team: data.team.id, name, roles: newRoles });
		});
		if (skipped.length) showToast(`Schon in der Liste: ${skipped.join(', ')}`, 'info');
		if (ok) names = '';
	}

	function rename(m: Member, input: HTMLInputElement) {
		const name = input.value.trim();
		if (!name || name === m.name) return;
		if (data.members.some((x) => x.id !== m.id && nameKey(x.name) === nameKey(name))) {
			input.value = m.name;
			return showToast(`${name} gibt es schon in der Liste.`);
		}
		act(() => pb.collection('members').update(m.id, { name }));
	}

	/** Roles: any combination per member – only the coach changes them. The linked login's
	 * permission follows on the server, so the account list is reloaded afterwards. */
	async function toggleRole(m: Member, role: MemberRole, box: HTMLInputElement) {
		const current = rolesOf(m);
		const next = current.includes(role) ? current.filter((r) => r !== role) : [...current, role];
		if (role === 'coach' && m.id === auth.user?.member && !next.includes('coach')) {
			box.checked = true;
			showToast('Du kannst dir die Trainer-Rechte nicht selbst entziehen. Das muss ein anderer Trainer machen.');
			return;
		}
		const ok = await act(() => pb.collection('members').update(m.id, { roles: next }));
		// If the server refused (e.g. own Trainer role), show the real state again.
		const fresh = data.members.find((x) => x.id === m.id);
		box.checked = fresh ? rolesOf(fresh).includes(role) : box.checked;
		if (isCoach()) loadAccounts();
	}

	function remove(m: Member) {
		if (!confirm(`${m.name} löschen? Alle Haken von ${m.name} werden mitgelöscht. Tipp: Stattdessen die Rolle „Inaktiv“ geben.`)) return;
		act(() => pb.collection('members').delete(m.id));
	}
</script>

{#snippet login(a: Membership)}
	{@const self = a.user === auth.user?.id}
	<button
		class="login tick on"
		title={`Mit Login verknüpft: ${a.email}${self ? ' (du)' : ' – antippen, um den Login zu löschen'}`}
		aria-label={`${a.name || a.email} hat einen Login`}
		onclick={() => !self && removeAccess(a)}
	>
		✓
	</button>
{/snippet}

{#if isCoach()}
	<Accounts members={data.members} />
{/if}

<h2>Mitglieder</h2>
{#if isCoach()}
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
</form>
{/if}

{#if groups.length || unlinked.length}
	<div class="card members-card" style="overflow-x: auto">
		<table class="members">
			<thead>
				<tr>
					<th>Name</th>
					<!-- Phones: the role names stand upright, so all columns fit without scrolling. -->
					{#each ROLES as r (r.id)}<th class="role-head"><span>{r.label}</span></th>{/each}
					<th><span class="sr-only">Aktionen</span></th>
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
								{#if isCoach()}
									<div class="row" style="flex-wrap: nowrap">
										<input value={m.name} onchange={(e) => rename(m, e.currentTarget)} aria-label="Name" />
										{#if a}{@render login(a)}{/if}
									</div>
								{:else}
									<span class="plain">{m.name}</span>
								{/if}
							</td>
							{#each ROLES as r (r.id)}
								<td class="role">
									{#if isCoach()}
										<input type="checkbox" checked={rolesOf(m).includes(r.id)} onchange={(e) => toggleRole(m, r.id, e.currentTarget)}
											aria-label={`${m.name}: ${r.label}`} />
									{:else}
										<span class="tick" class:on={rolesOf(m).includes(r.id)} role="img"
											aria-label={`${r.label}: ${rolesOf(m).includes(r.id) ? 'ja' : 'nein'}`}>{#if rolesOf(m).includes(r.id)}✓{/if}</span>
									{/if}
								</td>
							{/each}
							<td class="del">{#if isCoach()}<button class="small danger" onclick={() => remove(m)} title="Mitglied löschen">✕</button>{/if}</td>
						</tr>
					{/each}
				{/each}

				{#if isCoach() && unlinked.length}
					<tr class="group">
						<td colspan={columns}>Zugänge ohne Namen in der Liste <span class="count">({unlinked.length})</span></td>
					</tr>
					{#each unlinked as a (a.id)}
						{@const self = a.user === auth.user?.id}
						<tr>
							<td class="name">
								<select value="" onchange={(e) => updateAccount(a, { member: e.currentTarget.value })}
										aria-label={self ? 'Mich mit meinem Namen verknüpfen' : `Namen für ${a.name || a.email} wählen`}>
										<option value="">{self ? `${a.name || 'Ich'} – mich mit meinem Namen verknüpfen …` : `${a.name || a.email} – mit Namen verknüpfen …`}</option>
										{#each rowsOf(data.members) as m (m.id)}
											<option value={m.id} disabled={linkedMembers.has(m.id)}>{m.name}</option>
										{/each}
									</select>
							</td>
							<td colspan={ROLES.length} class="left">{@render login(a)} <span class="muted small">{a.email} · nur ansehen, bis der Login mit einem Namen verknüpft ist</span></td>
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
	<strong>Inaktiv</strong> = verletzt oder pausiert, zählt bei den Diensten nicht mit.
	<strong>Trainer</strong> darf alles, <strong>Kassenwart</strong> Dienste und Kasse, alle anderen nur ansehen.
	{#if isCoach()}<br />Heller Haken hinter dem Namen = hat einen Login. Antippen löscht den Login.{/if}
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
	.members td.name .row input {
		flex: 1;
	}
	.members .left {
		text-align: left;
	}
	/* Light tick: this member is linked to a login (e-mail). */
	.login {
		flex: none;
		opacity: 0.45;
		cursor: pointer;
	}
	.login:hover {
		opacity: 0.9;
	}
	.plain {
		display: inline-block;
		padding: 0.45rem 0;
	}
	tr.inactive .plain {
		color: var(--muted);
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
	/* Phones: still a table – role names upright, narrow columns, the name takes the rest. */
	@media (max-width: 600px) {
		.members th,
		.members td {
			padding: 0.3rem 0.15rem;
		}
		.members th.role-head {
			vertical-align: bottom;
			padding-bottom: 0.4rem;
			/* room for the longest role name ("Kassenwart") written upright */
			height: 5.5rem;
		}
		.members th.role-head span {
			display: block;
			width: max-content;
			margin: 0 auto;
			writing-mode: vertical-rl;
			transform: rotate(180deg);
			white-space: nowrap;
			font-size: 0.75rem;
			line-height: 1;
		}
		.members th.role-head,
		.members td.role {
			width: 1.6rem;
		}
		/* less frame around the table – more room for the names */
		.card.members-card {
			padding: 0.5rem 0.6rem;
		}
		.members td.name {
			padding-left: 0;
		}
		.members td.name input,
		.members td.name select {
			min-width: 0;
			padding: 0.3rem 0.45rem;
		}
		.members td.name .row {
			gap: 0.3rem;
		}
		.members td.del button {
			padding: 0.2rem 0.4rem;
		}
		.members td.left {
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
</style>

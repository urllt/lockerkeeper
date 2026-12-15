<script lang="ts">
	// Login: e-mail code (default) or password. Afterwards back to ?next=… (or the events).
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, login, loginWithCode, requestCode } from '#lib/auth.svelte.ts';
	import { errorMessage } from '#lib/pb.ts';
	import { codeDigits } from '#lib/validation.ts';

	// ---- Login: e-mail code (default) or password ---------------------------------------
	let mode = $state<'code' | 'password'>('code');
	let email = $state('');
	let password = $state('');
	let code = $state('');
	let otpId = $state('');
	let loginError = $state('');
	let info = $state('');
	let busy = $state(false);

	// Logged in (now or already): on to where the login was needed. Only own paths – never other sites.
	$effect(() => {
		if (!auth.user) return;
		const next = page.url.searchParams.get('next') ?? '';
		const target = next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : resolve('/(app)/events/[[view=eventview]]', {});
		goto(target, { replaceState: true });
	});

	function explain(err: unknown) {
		const e = err as { status?: number; response?: { message?: string } };
		if (e.status === 403) return e.response?.message || 'Dein Konto wartet noch auf die Freigabe durch den Trainer.';
		if (e.status === 429) return 'Zu viele Versuche. Bitte warte eine Minute.';
		if (e.status === 400) return mode === 'code' ? 'Der Code ist falsch oder abgelaufen.' : 'E-Mail oder Passwort falsch.';
		return errorMessage(err);
	}

	async function run(fn: () => Promise<void>) {
		busy = true;
		loginError = '';
		try {
			await fn();
		} catch (err) {
			loginError = explain(err);
		} finally {
			busy = false;
		}
	}

	const sendCode = (e: SubmitEvent) => {
		e.preventDefault();
		return run(async () => {
			otpId = await requestCode(email.trim());
			info = `Wir haben dir einen 6-stelligen Code an ${email.trim()} geschickt (auch im Spam-Ordner nachsehen).`;
		});
	};
	const checkCode = (e: SubmitEvent) => {
		e.preventDefault();
		if (code.length !== 6) {
			loginError = 'Der Code hat 6 Ziffern – bitte vollständig eingeben.';
			return;
		}
		return run(async () => {
			await loginWithCode(otpId, code);
			code = '';
			otpId = '';
			info = '';
		});
	};
	const withPassword = (e: SubmitEvent) => {
		e.preventDefault();
		return run(async () => {
			await login(email.trim(), password);
			password = '';
		});
	};
	function switchMode(m: typeof mode) {
		mode = m;
		loginError = '';
		info = '';
		otpId = '';
	}
</script>

<svelte:head><title>Anmelden – Kabinenwart</title></svelte:head>

{#if !auth.user}
	<h1>Anmelden</h1>
	<p class="muted small">
		Zwei Wege: mit einem Einmalcode, den wir dir per E-Mail schicken – oder mit deinem eigenen Passwort, das du dir nach
		der ersten Anmeldung im Profil festlegst.
	</p>
	<div class="card stack">
		{#if mode === 'code'}
			{#if !otpId}
				<form class="stack" onsubmit={sendCode}>
					<label class="field">E-Mail <input type="email" autocomplete="email" bind:value={email} required /></label>
					<button class="primary" type="submit" disabled={busy}>Code per E-Mail senden</button>
				</form>
			{:else}
				<p class="notice">{info}</p>
				<form class="stack" onsubmit={checkCode}>
					<label class="field">
						Code
						<input
							inputmode="numeric"
							autocomplete="one-time-code"
							bind:value={() => code, (v) => (code = codeDigits(v))}
							required
						/>
					</label>
					<button class="primary" type="submit" disabled={busy}>Anmelden</button>
					<button type="button" class="small" onclick={() => switchMode('code')}>Andere E-Mail / neuen Code</button>
				</form>
			{/if}
		{:else}
			<form class="stack" onsubmit={withPassword}>
				<label class="field">E-Mail <input type="email" autocomplete="username" bind:value={email} required /></label>
				<label class="field">Passwort <input type="password" autocomplete="current-password" bind:value={password} required /></label>
				<button class="primary" type="submit" disabled={busy}>Anmelden</button>
			</form>
		{/if}
		{#if loginError}<p class="error">{loginError}</p>{/if}
		<p class="muted small">
			{#if mode === 'code'}
				<button class="link" type="button" onclick={() => switchMode('password')}>Mit Passwort anmelden</button>
			{:else}
				<button class="link" type="button" onclick={() => switchMode('code')}>Stattdessen Code per E-Mail</button>
			{/if}
		</p>
	</div>
	<p class="muted small">Noch kein Konto? Den Einladungslink bekommst du vom Trainer.</p>
	<a href={resolve('/')}>← Zur Startseite</a>
{/if}

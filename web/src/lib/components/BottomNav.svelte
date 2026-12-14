<script lang="ts">
	// Phones: the main tabs of the login area as a bar at the bottom of the screen (within reach
	// of the thumb). Up to 4 tabs fit; with more, the 4th place is "Mehr" and opens the rest
	// (plus the public view) as a list from the bottom. Hidden on larger screens (top tabs there)
	// and while somebody types into a field (the keyboard needs the room).
	import type { Component } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { Ellipsis, ExternalLink } from '@lucide/svelte';

	type Tab = { href: string; label: string; icon: Component<{ size?: number }> };
	let { tabs, isActive, publicLink = '' }: { tabs: Tab[]; isActive: (href: string) => boolean; publicLink?: string } = $props();

	const MAX = 5;
	const direct = $derived(tabs.length <= MAX ? tabs : tabs.slice(0, MAX - 1));
	const more = $derived(tabs.length <= MAX ? [] : tabs.slice(MAX - 1));
	const moreActive = $derived(more.some((t) => isActive(t.href)));

	let open = $state(false);
	let typing = $state(false);
	afterNavigate(() => (open = false));

	const TEXT_FIELDS = 'textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])';
	function focusin(e: FocusEvent) {
		typing = e.target instanceof HTMLElement && e.target.matches(TEXT_FIELDS);
	}
</script>

<svelte:document onfocusin={focusin} onfocusout={() => (typing = false)} />
<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = false)} />

<nav class="bottom-nav" class:hidden={typing} aria-label="Bereiche" style:--items={direct.length + (more.length ? 1 : 0)}>
	{#each direct as t (t.href)}
		<a href={t.href} class:on={isActive(t.href)} aria-current={isActive(t.href) ? 'page' : undefined}>
			<span class="ic"><t.icon size={21} /></span>{t.label}
		</a>
	{/each}
	{#if more.length}
		<button class:on={open || moreActive} aria-expanded={open} aria-haspopup="dialog" onclick={() => (open = !open)}>
			<span class="ic"><Ellipsis size={21} /></span>Mehr
		</button>
	{/if}
</nav>

{#if open}
	<button class="sheet-bg" aria-label="Schließen" onclick={() => (open = false)}></button>
	<div class="sheet" role="dialog" aria-label="Weitere Bereiche">
		<div class="grip"></div>
		{#each more as t (t.href)}
			<a href={t.href} class:on={isActive(t.href)}><t.icon size={20} />{t.label}</a>
		{/each}
		{#if publicLink}<a href={publicLink}><ExternalLink size={20} />Öffentliche Ansicht</a>{/if}
	</div>
{/if}

<style>
	.bottom-nav,
	.sheet,
	.sheet-bg {
		display: none;
	}
	@media (max-width: 600px) {
		.bottom-nav {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 50;
			display: grid;
			grid-template-columns: repeat(var(--items), minmax(0, 1fr));
			padding: 0.3rem max(0.25rem, env(safe-area-inset-right)) calc(0.3rem + env(safe-area-inset-bottom))
				max(0.25rem, env(safe-area-inset-left));
			background: var(--card);
			border-top: 1px solid var(--line);
			transition: transform 0.15s;
		}
		/* Slightly see-through where the browser can blur what's behind. */
		@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
			.bottom-nav {
				background: color-mix(in srgb, var(--card) 88%, transparent);
				backdrop-filter: blur(12px);
				-webkit-backdrop-filter: blur(12px);
			}
		}
		.bottom-nav.hidden {
			transform: translateY(110%);
		}
		.bottom-nav a,
		.bottom-nav button {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 0.15rem;
			min-height: 3.2rem;
			padding: 0.25rem 0 0.1rem;
			border: none;
			border-radius: 0;
			background: none;
			color: var(--muted);
			font: inherit;
			font-size: 0.7rem;
			text-decoration: none;
			white-space: nowrap;
		}
		.ic {
			display: grid;
			place-items: center;
			width: 3.25rem;
			height: 1.75rem;
			border-radius: 999px;
		}
		.bottom-nav .on {
			color: var(--accent);
			font-weight: 600;
		}
		.bottom-nav .on .ic {
			background: var(--accent-soft);
		}
		.sheet-bg {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 60;
			border: none;
			border-radius: 0;
			padding: 0;
			background: rgb(0 0 0 / 0.35);
		}
		.sheet {
			display: block;
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 61;
			padding: 0.5rem 1rem calc(1rem + env(safe-area-inset-bottom));
			border-radius: 16px 16px 0 0;
			background: var(--card);
			box-shadow: 0 -8px 24px rgb(0 0 0 / 0.15);
		}
		.grip {
			width: 2.25rem;
			height: 5px;
			margin: 0.15rem auto 0.6rem;
			border-radius: 3px;
			background: var(--line);
		}
		.sheet a {
			display: flex;
			align-items: center;
			gap: 0.75rem;
			padding: 0.85rem 0.25rem;
			border-bottom: 1px solid var(--line);
			color: var(--text);
			text-decoration: none;
			font-size: 1rem;
		}
		.sheet a:last-child {
			border-bottom: none;
		}
		.sheet a.on {
			color: var(--accent);
			font-weight: 600;
		}
		.sheet :global(svg) {
			color: var(--muted);
		}
	}
</style>

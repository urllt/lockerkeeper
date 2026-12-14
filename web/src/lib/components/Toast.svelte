<script lang="ts">
	import { CircleAlert, Info, X } from '@lucide/svelte';
	import { hideToast, toast } from '../toast.svelte';
</script>

{#if toast.message}
	{#key toast.id}
		<div class="toast {toast.kind}" role="alert">
			{#if toast.kind === 'error'}<CircleAlert size={18} class="icon" />{:else}<Info size={18} class="icon" />{/if}
			<span>{toast.message}</span>
			<button onclick={hideToast} aria-label="Schließen"><X size={16} /></button>
		</div>
	{/key}
{/if}

<style>
	.toast {
		position: fixed;
		left: 50%;
		bottom: 1.5rem;
		transform: translateX(-50%);
		z-index: 100;
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		max-width: min(32rem, calc(100vw - 2rem));
		padding: 0.85rem 1rem;
		border-radius: var(--radius);
		background: var(--card);
		color: var(--text);
		border: 2px solid var(--danger);
		box-shadow: 0 12px 32px rgb(0 0 0 / 0.35);
		animation: pop 0.18s ease-out;
	}
	.toast.info {
		border-color: var(--accent);
	}
	.toast :global(.icon) {
		flex: none;
		margin-top: 0.1rem;
		color: var(--danger);
	}
	.toast.info :global(.icon) {
		color: var(--accent);
	}
	button {
		border: none;
		background: none;
		padding: 0 0.2rem;
		color: var(--muted);
		cursor: pointer;
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translate(-50%, 0.5rem);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}
	/* Phones with the bar at the bottom: show the message above it. */
	@media (max-width: 600px) {
		:global(body:has(.bottom-nav)) .toast {
			bottom: calc(5rem + env(safe-area-inset-bottom));
		}
	}
</style>

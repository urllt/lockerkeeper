<script lang="ts">
	// Round profile picture; shows a person silhouette when there is no picture.
	let { src = '', size = 36, alt = '' }: { src?: string; size?: number; alt?: string } = $props();
</script>

<span class="avatar" style:width="{size}px" style:height="{size}px">
	{#if src}
		<img {src} {alt} width={size} height={size} />
	{:else}
		<svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} aria-hidden="true">
			<circle cx="12" cy="8" r="4.2" fill="currentColor" />
			<path d="M3.5 21c0-4.4 3.8-7.5 8.5-7.5s8.5 3.1 8.5 7.5z" fill="currentColor" />
		</svg>
	{/if}
</span>

<style>
	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		overflow: hidden;
		background: var(--line);
		color: var(--muted);
		flex: none;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>

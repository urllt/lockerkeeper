<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import TopBar from '#lib/components/TopBar.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Team-Dienste</title>
</svelte:head>

<TopBar />

<main>
	{@render children()}
</main>

<Toast />

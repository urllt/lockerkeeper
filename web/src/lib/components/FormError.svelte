<script lang="ts">
	// One look for wrong input in every form: red box under the fields (the field itself gets a red border via aria-invalid).
	let { problem }: { problem: { message: string } | null | undefined } = $props();
</script>

{#if problem}
	<p class="form-error" role="alert">⚠️ {problem.message}</p>
{/if}

import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// During development PocketBase runs separately on :8090 (see README); Vite proxies to it.
const pocketbase = process.env.PB_DEV_URL ?? 'http://127.0.0.1:8090';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Single-page app: the build output is served by PocketBase from pb_public,
			// which falls back to index.html for unknown paths.
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	server: {
		proxy: {
			'/api': pocketbase,
			'/_': pocketbase
		}
	}
});

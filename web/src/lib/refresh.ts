// Phones keep a page open in the background for hours (and a home screen app has no reload
// button), so the data is loaded again when somebody comes back to the app.

/**
 * Calls `fn` when the page is shown again after it was in the background for at least
 * `minAway` ms (other app, locked screen, other tab) or comes back from the browser's cache.
 * Returns the function that removes the listeners (for `$effect`).
 */
export function onReturn(fn: () => void, minAway = 30_000) {
	let hiddenAt = 0;
	const visibility = () => {
		if (document.visibilityState === 'hidden') hiddenAt = Date.now();
		else if (hiddenAt && Date.now() - hiddenAt >= minAway) {
			hiddenAt = 0;
			fn();
		} else hiddenAt = 0;
	};
	const pageshow = (e: PageTransitionEvent) => {
		if (e.persisted) fn();
	};
	document.addEventListener('visibilitychange', visibility);
	window.addEventListener('pageshow', pageshow);
	return () => {
		document.removeEventListener('visibilitychange', visibility);
		window.removeEventListener('pageshow', pageshow);
	};
}

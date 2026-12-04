// Apply the saved light/dark choice before the page is drawn (no flash).
// A file instead of an inline script, so the Content-Security-Policy can forbid inline scripts.
try {
	var t = localStorage.getItem('lockerkeeper:theme');
	if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}

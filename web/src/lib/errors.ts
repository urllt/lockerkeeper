// Error texts from the server in German. Our own hooks already answer in German; PocketBase's
// built-in messages (validation, missing rights, rate limit) are English and translated here.

type ServerError = {
	status?: number;
	response?: { message?: string; data?: Record<string, { code?: string; message: string }> };
};

const FIELD: Record<string, string> = {
	oldPassword: 'Aktuelles Passwort',
	password: 'Passwort',
	passwordConfirm: 'Passwort (Wiederholung)',
	email: 'E-Mail',
	name: 'Name',
	avatar: 'Profilbild'
};

const CODE: Record<string, string> = {
	validation_required: 'fehlt',
	validation_invalid_old_password: 'ist falsch',
	validation_not_unique: 'ist schon vergeben',
	validation_invalid_email: 'ist keine gültige E-Mail-Adresse',
	validation_is_email: 'ist keine gültige E-Mail-Adresse',
	validation_values_mismatch: 'stimmt nicht überein',
	validation_min_text_constraint: 'ist zu kurz',
	validation_max_text_constraint: 'ist zu lang',
	validation_length_out_of_range: 'ist zu kurz oder zu lang',
	validation_invalid_mime_type: 'hat ein Format, das nicht geht – bitte JPG oder PNG',
	validation_file_size_limit: 'ist zu groß'
};

const MESSAGE: Record<string, string> = {
	"The requested resource wasn't found.": 'Nicht gefunden – vielleicht wurde es gerade gelöscht.',
	'You are not allowed to perform this request.': 'Dafür fehlen dir die Rechte.',
	'Only superusers can perform this action.': 'Dafür fehlen dir die Rechte.',
	'Missing or invalid authentication.': 'Bitte melde dich neu an.',
	'The request requires valid record authorization token.': 'Bitte melde dich neu an.',
	'Too Many Requests.': 'Zu viele Versuche – bitte kurz warten.',
	'Something went wrong while processing your request.': 'Das hat nicht geklappt. Bitte nochmal versuchen.',
	'Failed to create record.': 'Speichern hat nicht geklappt.',
	'Failed to update record.': 'Speichern hat nicht geklappt.',
	'Failed to read the submitted data.': 'Die Daten sind nicht vollständig angekommen – bitte nochmal versuchen.',
	'Request entity too large.': 'Die Datei ist zu groß.'
};

export function errorMessage(err: unknown): string {
	const e = err as ServerError;
	if (e?.status === 0) return 'Server nicht erreichbar.';
	const fields = e?.response?.data ? Object.entries(e.response.data) : [];
	if (fields.length) {
		return fields
			.map(([k, v]) => (v.code && CODE[v.code] ? `${FIELD[k] ?? k} ${CODE[v.code]}` : `${FIELD[k] ?? k}: ${v.message}`))
			.join(', ');
	}
	const message = e?.response?.message;
	if (message) return MESSAGE[message] ?? message;
	return err instanceof Error ? err.message : String(err);
}

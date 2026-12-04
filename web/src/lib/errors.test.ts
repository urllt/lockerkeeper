// Run with: npm test (from the repository root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from './errors.ts';

const fail = (status: number, message: string, data = {}) => ({ status, response: { message, data } });

test('server errors in German', () => {
	assert.equal(errorMessage({ status: 0 }), 'Server nicht erreichbar.');
	assert.equal(errorMessage(fail(404, "The requested resource wasn't found.")), 'Nicht gefunden – vielleicht wurde es gerade gelöscht.');
	assert.equal(errorMessage(fail(429, 'Too Many Requests.')), 'Zu viele Versuche – bitte kurz warten.');
	// Our own (German) messages stay as they are.
	assert.equal(errorMessage(fail(400, 'Die Antwortfrist ist abgelaufen.')), 'Die Antwortfrist ist abgelaufen.');
	assert.equal(
		errorMessage(fail(400, 'Failed to update record.', { oldPassword: { code: 'validation_invalid_old_password', message: 'Missing or invalid old password.' } })),
		'Aktuelles Passwort ist falsch'
	);
	assert.equal(errorMessage(fail(400, 'x', { team: { code: 'something_new', message: 'Bad team.' } })), 'team: Bad team.');
});

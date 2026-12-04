// Error messages for wrong input – one wording everywhere, the same as the server's
// (backend/pb_hooks/lib/messages.js). Forms show them inline under the fields.
import type { Absence } from './types.ts';

export const MSG = {
	END_BEFORE_START: '„Ende“ muss nach „Beginn“ liegen.',
	MEET_AFTER_START: '„Treffen“ darf nicht nach „Beginn“ liegen.',
	UNTIL_BEFORE_DATE: '„Bis einschließlich“ darf nicht vor „Datum“ liegen.',
	UNTIL_MISSING: 'Bitte „Bis einschließlich“ angeben.',
	ABSENCE_TO_BEFORE_FROM: '„Bis einschließlich“ darf nicht vor „von“ liegen.',
	absenceOverlap: (name: string) => `${name || 'Diese Person'} ist in diesem Zeitraum schon abwesend eingetragen.`,
	IMPORT_BAD_URL: 'Bitte den Link zu eurer Mannschaft auf handball.net einfügen (z. B. https://www.handball.net/team/12345).',
	DEADLINE_TIME: 'Bitte eine Uhrzeit für die Antwortfrist angeben.',
	IMPORT_DEADLINE_TIME: 'Bitte eine Uhrzeit für die Antwortfrist angeben.',
	IMPORT_DEADLINE_HOURS: 'Bitte angeben, wie viele Stunden vor Beginn die Antwortfrist endet.'
};

/** Link to a team on handball.net (team page, calendar link or team number) – same check as the server. */
export const isHandballNetTeam = (input: string) =>
	/^\d+$/.test(input.trim()) ||
	/^(?:https?|webcal):\/\/(?:www\.)?handball\.net\/(?:kalender\/)?team\/\d+(?:\.ics)?(?:[/?#].*)?$/i.test(input.trim());

/** A problem with a form: which field is wrong and what to tell the user. */
export interface Problem<F extends string = string> {
	field: F;
	message: string;
}

/** Absence form: "to" not before "from", no overlap with another absence of the same member. */
export function absenceProblem(
	form: { member: string; from: string; to: string },
	absences: Pick<Absence, 'id' | 'member' | 'from' | 'to'>[],
	editingId: string | null,
	name: string
): Problem<'from' | 'to'> | null {
	if (form.from && form.to && form.to < form.from) return { field: 'to', message: MSG.ABSENCE_TO_BEFORE_FROM };
	const clash = absences.some(
		(a) => a.id !== editingId && a.member === form.member && a.from.slice(0, 10) <= form.to && a.to.slice(0, 10) >= form.from
	);
	if (clash) return { field: 'from', message: MSG.absenceOverlap(name) };
	return null;
}

/**
 * Login code as typed, pasted or filled in from the mail app: only the digits, at most 6.
 * Pasted codes often bring invisible extras (a space, "033 145", a line break) that a strict
 * input pattern would reject although the code looks right.
 */
export const codeDigits = (value: string) => value.replace(/\D/g, '').slice(0, 6);

// Run with: npm test (from the repository root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fines, participation, percent, periodStart } from './stats.ts';
import type { Attendance, EventGuest, Member, Penalty, TeamEvent, Transaction } from './types.ts';

const base = { created: '2026-01-01 00:00:00.000Z', updated: '' };
const member = (id: string, name: string, roles: Member['roles'] = ['player'], created = base.created): Member =>
	({ ...base, created, id, team: 't', name, roles, excluded_duty_types: [] }) as Member;
const event = (id: string, kind: TeamEvent['kind'], start: string, default_answer = ''): TeamEvent =>
	({ ...base, id, team: 't', title: id, kind, start, default_answer }) as unknown as TeamEvent;
const answer = (event: string, m: string, status: Attendance['status']): Attendance =>
	({ ...base, id: `${event}${m}`, team: 't', event, member: m, status }) as Attendance;

test('season starts on 1 July', () => {
	assert.equal(new Date(periodStart('season', new Date(2026, 11, 15))).toDateString(), new Date(2026, 6, 1).toDateString());
	assert.equal(new Date(periodStart('season', new Date(2027, 2, 1))).toDateString(), new Date(2026, 6, 1).toDateString());
	assert.equal(periodStart('all', new Date()), 0);
});

test('participation: past trainings only, default answer counts, coaches without player role and inactive left out', () => {
	const members = [member('a', 'Alex'), member('b', 'Bo'), member('c', 'Coach', ['coach']), member('i', 'Ina', ['player', 'inactive']), member('n', 'Neu', ['player'], '2026-12-05 00:00:00.000Z')];
	const events = [
		event('t1', 'training', '2026-12-01 18:00:00.000Z'),
		event('t2', 'training', '2026-12-08 18:00:00.000Z', 'yes'),
		event('g1', 'game', '2026-12-06 18:00:00.000Z'),
		event('t3', 'training', '2026-12-20 18:00:00.000Z') // future
	];
	const attendance = [answer('t1', 'a', 'yes'), answer('t1', 'b', 'no'), answer('t2', 'b', 'no'), answer('g1', 'a', 'yes'), answer('t3', 'a', 'yes')];
	const guests = [{ ...base, id: 'x', team: 't', event: 't2', name: 'Gast', note: '' }] as EventGuest[];
	const now = new Date('2026-12-15T12:00:00Z').getTime();
	const r = participation(events, members, attendance, guests, { kinds: ['training'], from: 0, now });
	assert.equal(r.events, 2);
	assert.deepEqual(
		r.rows.map((x) => [x.member.name, x.events, x.yes, x.no, x.open, percent(x.rate)]),
		[
			['Alex', 2, 2, 0, 0, '100 %'],
			['Neu', 1, 1, 0, 0, '100 %'], // joined on 5.12.: only t2 (default "yes") counts
			['Bo', 2, 0, 2, 0, '0 %']
		]
	);
	assert.equal(percent(r.average), '67 %');
	// Overview table: newest event first, one cell per player and event, empty before joining.
	assert.deepEqual(r.columns.map((c) => [c.event.id, c.yes, c.guests]), [['t2', 2, 1], ['t1', 1, 0]]);
	const cells = Object.fromEntries(r.rows.map((x) => [x.member.name, x.cells]));
	assert.deepEqual(cells['Alex'], { t1: 'yes', t2: 'yes' });
	assert.deepEqual(cells['Bo'], { t1: 'no', t2: 'no' });
	assert.deepEqual(cells['Neu'], { t2: 'yes' }); // t1 was before Neu joined
	assert.equal(r.guestsPerEvent, 0.5);
	const games = participation(events, members, attendance, guests, { kinds: ['game'], from: 0, now });
	assert.deepEqual(games.rows.map((x) => [x.member.name, x.yes, x.open]), [['Alex', 1, 0], ['Bo', 0, 1], ['Neu', 0, 1]]);
});

test('fines: totals, per person (most expensive first), open money and open non-monetary fines', () => {
	const members = [member('a', 'Alex'), member('b', 'Bo')];
	const p = (id: string, m: string, title: string, amount: number, date: string, done_at = ''): Penalty =>
		({ ...base, id, team: 't', member: m, penalty_type: '', title, amount, date, note: '', done_at }) as Penalty;
	const penalties = [
		p('1', 'a', 'Zu spät', 5, '2026-12-01 12:00:00.000Z'),
		p('2', 'a', 'Zu spät', 2.5, '2026-12-03 12:00:00.000Z'),
		p('3', 'b', 'Trikot vergessen', 3, '2026-12-04 12:00:00.000Z'),
		p('4', 'b', 'Kuchen', 0, '2026-12-05 12:00:00.000Z'),
		p('5', 'b', 'Zu spät', 5, '2026-06-01 12:00:00.000Z') // before the period
	];
	const transactions = [{ ...base, id: 'x', penalty: '1', amount: 5 }] as unknown as Transaction[];
	const r = fines(penalties, members, transactions, { from: new Date('2026-07-01').getTime() });
	assert.deepEqual(r.total, { count: 4, money: 10.5, open: 5.5, other: 1, otherOpen: 1 });
	assert.deepEqual(r.rows.map((x) => [x.member.name, x.count, x.money, x.open, x.other]), [['Alex', 2, 7.5, 2.5, 0], ['Bo', 2, 3, 3, 1]]);
	assert.deepEqual(r.types.map((t) => [t.title, t.count, t.money]), [['Zu spät', 2, 7.5], ['Trikot vergessen', 1, 3], ['Kuchen', 1, 0]]);
});

test('participation: events nobody answered (and without default answer) are left out', () => {
	const members = [member('a', 'Alex')];
	const events = [event('t1', 'training', '2026-12-01 18:00:00.000Z'), event('imported', 'training', '2026-12-02 18:00:00.000Z')];
	const r = participation(events, members, [answer('t1', 'a', 'yes')], [], { kinds: ['training'], from: 0, now: Date.parse('2026-12-15T00:00:00Z') });
	assert.equal(r.events, 1);
	assert.equal(percent(r.rows[0].rate), '100 %');
});

test('fines: grouped by catalogue entry (late fines with different minutes count as one)', () => {
	const members = [member('a', 'Alex')];
	const p = (id: string, title: string, amount: number): Penalty =>
		({ ...base, id, team: 't', member: 'a', penalty_type: 'late', title, amount, date: '2026-12-01 12:00:00.000Z', note: '', done_at: '' }) as Penalty;
	const types = [{ ...base, id: 'late', team: 't', name: 'Zu spät' }] as unknown as Parameters<typeof fines>[3]['types'];
	const r = fines([p('1', 'Zu spät (3 Min.)', 3), p('2', 'Zu spät (7 Min.)', 7)], members, [], { from: 0, types });
	assert.deepEqual(r.types.map((t) => [t.title, t.count, t.money]), [['Zu spät', 2, 10]]);
});

test('fines: a catalogue fine and a free fine with the same name are one group (no duplicate rows)', () => {
	const members = [member('a', 'Alex')];
	const p = (id: string, type: string, title: string): Penalty =>
		({ ...base, id, team: 't', member: 'a', penalty_type: type, title, amount: 2, date: '2026-12-01 12:00:00.000Z', note: '', done_at: '' }) as Penalty;
	const types = [{ ...base, id: 'late', team: 't', name: 'Zu spät' }] as unknown as Parameters<typeof fines>[3]['types'];
	const r = fines([p('1', 'late', 'Zu spät (3 Min.)'), p('2', '', 'Zu spät')], members, [], { from: 0, types });
	assert.deepEqual(r.types.map((t) => [t.title, t.count]), [['Zu spät', 2]]);
});

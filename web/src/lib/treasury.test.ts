// Run with: npm test (from the repository root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	contributionPayments,
	contributionStatus,
	euro,
	euroSigned,
	openPerMember,
	openTotals,
	totals,
	transactionsCsv
} from './treasury.ts';
import type { Contribution, Member, Penalty, Transaction } from './types.ts';

const base = { created: '', updated: '', team: 't' };
const member = (id: string, roles: Member['roles'] = ['player'], exempt: string[] = []): Member => ({
	...base,
	id,
	name: id,
	roles,
	excluded_duty_types: [],
	excluded_contributions: exempt
});
const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
	...base,
	id,
	date: '2026-12-01 10:00:00.000Z',
	amount,
	category: amount < 0 ? 'expense' : 'income',
	description: '',
	member: '',
	penalty: '',
	contribution: '',
	booked_by: 'Coach',
	...extra
});
const contribution: Contribution = { ...base, id: 'c1', name: 'Januar', amount: 20, due: '' };
const penalty = (id: string, memberId: string, amount: number): Penalty => ({
	...base,
	id,
	member: memberId,
	penalty_type: '',
	title: 'Zu spät',
	amount,
	date: '',
	note: '',
	done_at: ''
});

const members = [member('anna'), member('ben'), member('carl', ['inactive']), member('dora', ['player'], ['c1'])];
const transactions = [
	tx('t1', 20, { category: 'contribution', contribution: 'c1', member: 'anna' }),
	tx('t2', 2, { category: 'penalty', penalty: 'p1', member: 'ben' }),
	tx('t3', -12.3),
	tx('t4', 0.1),
	tx('t5', 0.2)
];

test('balance, income and expenses', () => {
	assert.deepEqual(totals(transactions), { balance: 10, income: 22.3, expenses: 12.3 });
});

test('contribution status ignores inactive and exempt members', () => {
	const s = contributionStatus(contribution, members, contributionPayments(transactions));
	assert.equal(s.total, 2); // anna, ben
	assert.equal(s.paid, 1);
	assert.deepEqual(s.open.map((m) => m.id), ['ben']);
	assert.equal(s.openAmount, 20);
});

test('open amounts per member and in total', () => {
	const penalties = [penalty('p1', 'ben', 2), penalty('p2', 'anna', 5), penalty('p3', 'anna', 0)];
	const open = openPerMember(members, penalties, [contribution], transactions);
	assert.deepEqual(open.get('anna'), { penalties: 5, contributions: 0 });
	assert.deepEqual(open.get('ben'), { penalties: 0, contributions: 20 });
	assert.equal(open.has('carl'), false);
	assert.deepEqual(openTotals(members, penalties, [contribution], transactions), { penalties: 5, contributions: 20 });
});

test('euro formatting', () => {
	assert.equal(euro(12.5).replace(/\s/g, ' '), '12,50 €');
	assert.equal(euroSigned(-3).replace(/\s/g, ' '), '−3,00 €');
	assert.equal(euroSigned(20).replace(/\s/g, ' '), '+20,00 €');
});

test('CSV export', () => {
	const csv = transactionsCsv([tx('x', -12.3, { description: 'Bälle "Größe 2"' })], () => '');
	assert.equal(csv.split('\r\n')[0], 'Datum;Art;Beschreibung;Mitglied;Betrag;Gebucht von;Vertraulich');
	assert.equal(csv.split('\r\n')[1], '2026-12-01;Ausgabe;"Bälle ""Größe 2""";"";-12,30;"Coach";');
	const gift = transactionsCsv([tx('y', -80, { description: 'Geschenk', private: true })], () => '');
	assert.ok(gift.split('\r\n')[1].endsWith(';ja'));
});

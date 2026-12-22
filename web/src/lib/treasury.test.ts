// Run with: npm test (from the repository root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	contributionPayments,
	contributionStatus,
	euro,
	euroSigned,
	fineRateLabel,
	lateFine,
	memberOverview,
	fineWhat,
	openFinesByMember,
	openPerMember,
	parseEuro,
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
	assert.equal(csv.split('\r\n')[1], '2026-12-01;Ausgabe;"Bälle ""Größe 2""";"";-12,30;"Coach"');
});

test('fine per started 5 minutes late', () => {
	assert.deepEqual(lateFine(7, 5, 5), { blocks: 2, amount: 10 }); // 7 min → 2 started blocks
	assert.deepEqual(lateFine(5, 5, 5), { blocks: 1, amount: 5 });
	assert.deepEqual(lateFine(1, 5, 5), { blocks: 1, amount: 5 });
	assert.deepEqual(lateFine(11, 5, 10), { blocks: 3, amount: 30 }); // match day: double rate
	assert.deepEqual(lateFine(0, 5, 5), { blocks: 0, amount: 0 });
	assert.deepEqual(lateFine(3, 5, 0.5), { blocks: 1, amount: 0.5 });
	assert.equal(fineRateLabel({ amount: 5, per_minutes: 5 }).replace(/\u00a0/g, ' '), '5,00 € pro angefangene 5 Min.');
	assert.equal(fineRateLabel({ amount: 2 }).replace(/\u00a0/g, ' '), '2,00 €');
});

test('typed amounts', () => {
	assert.equal(parseEuro('12,50'), 12.5);
	assert.equal(parseEuro('-3'), 3);
	assert.equal(parseEuro('12,50 €'), 12.5);
	assert.equal(parseEuro(' 7 € '), 7);
	assert.equal(parseEuro('1.234,50'), 1234.5);
	assert.equal(parseEuro('4.5'), 4.5);
	assert.equal(parseEuro('abc'), 0);
	assert.equal(parseEuro(''), 0);
});

test('open fines per person and one person\'s overview', () => {
	const fine = (id: string, m: string, amount: number, extra: Partial<Penalty> = {}): Penalty => ({
		...base, id, member: m, penalty_type: '', title: id, amount, date: '2026-12-01 10:00:00.000Z', note: '', done_at: '', ...extra
	});
	const members = [member('Bo'), member('Al'), member('Cy')];
	const penalties = [fine('late', 'Bo', 5), fine('phone', 'Al', 5), fine('paid', 'Al', 2), fine('cake', 'Cy', 0), fine('done', 'Bo', 0, { done_at: 'x' })];
	const transactions = [tx('t1', 2, { member: 'Al', penalty: 'paid', category: 'penalty' })];
	assert.deepEqual(openFinesByMember(members, penalties, transactions), [
		{ id: 'Al', name: 'Al', amount: 5, other: [] },
		{ id: 'Bo', name: 'Bo', amount: 5, other: [] },
		{ id: 'Cy', name: 'Cy', amount: 0, other: ['cake'] }
	]);
	// Non-monetary fines named by what has to be done (catalogue description), not by the reason.
	const what = (p: Penalty) => (p.title === 'cake' ? 'Kasten Bier' : '');
	assert.deepEqual(openFinesByMember(members, penalties, transactions, what).find((o) => o.id === 'Cy')?.other, ['Kasten Bier']);
	assert.deepEqual(openFinesByMember(members, penalties, transactions, () => '').find((o) => o.id === 'Cy')?.other, ['cake']);
	assert.equal(fineWhat('Bier umgeworfen', 'Kasten Bier'), 'Kasten Bier');
	assert.equal(fineWhat('Kuchen mitbringen', 'Selbstgebacken, zum nächsten Training – muss für alle reichen.'), 'Kuchen mitbringen');
	assert.equal(fineWhat('Kuchen mitbringen', ''), 'Kuchen mitbringen');
	const c: Contribution = { ...base, id: 'c1', name: 'Saison', amount: 30, due: '' };
	const o = memberOverview(members[1], { penalties, contributions: [c], transactions }, transactions);
	assert.deepEqual(o.openFines.map((p) => p.id), ['phone']);
	assert.deepEqual([o.openMoney, o.paidTotal, o.payments.length, o.contributions[0].paid], [35, 2, 1, undefined]);
});

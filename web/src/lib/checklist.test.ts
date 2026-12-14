// Run with: npm test (from the repository root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellKey, columnStatus, columnsOf, currentRound, fitColumns, indexChecks, isExcluded, listEntries, roleLabels, rowsOf } from './checklist.ts';
import type { DutyCheck, DutyType, Member } from './types.ts';

const base = { created: '', updated: '', team: 't' };
const type = (id: string, name: string, sort: number, rounds: number): DutyType => ({ ...base, id, name, icon: '', sort, rounds });
const member = (id: string, excluded: string[] = [], roles: Member['roles'] = ['player']): Member => ({
	...base,
	id,
	name: id[0].toUpperCase() + id.slice(1),
	roles,
	excluded_duty_types: excluded
});
const check = (m: string, t: string, round: number): DutyCheck => ({
	...base,
	id: `${m}${t}${round}`,
	member: m,
	duty_type: t,
	round,
	done_at: '',
	note: '',
	checked_by: ''
});

// Same situation as the team's spreadsheet.
const types = [type('trikots', 'Trikots', 2, 2), type('leibchen', 'Leibchen', 1, 2)];
const members = [
	member('aaron', ['trikots']),
	member('benni', ['trikots']),
	member('marc', ['trikots']),
	member('samu'),
	member('alex'),
	member('julius'),
	member('ex', [], ['inactive'])
];
const checks = [
	check('aaron', 'leibchen', 1),
	check('marc', 'leibchen', 1),
	check('alex', 'leibchen', 1),
	check('samu', 'trikots', 1),
	check('alex', 'trikots', 1),
	check('julius', 'trikots', 1),
	check('alex', 'trikots', 2)
];

test('columns are grouped by duty type in sort order, rounds ascending', () => {
	assert.deepEqual(
		columnsOf(types, checks).map((c) => c.label),
		['Leibchen 1', 'Leibchen 2', 'Trikots 1', 'Trikots 2']
	);
});

test('a round with ticks is never hidden, even if rounds is lower', () => {
	const cols = columnsOf([type('x', 'X', 1, 1)], [check('alex', 'x', 3)]);
	assert.deepEqual(cols.map((c) => c.round), [1, 2, 3]);
});

test('lastRounds only shows the newest rounds', () => {
	const cols = columnsOf([type('x', 'X', 1, 5)], [], 2);
	assert.deepEqual(cols.map((c) => c.label), ['X 4', 'X 5']);
});

test('fitColumns keeps the current round and the ones after it, every duty type takes turns', () => {
	const cols = columnsOf([type('x', 'X', 1, 5), type('y', 'Y', 2, 2)], []);
	const current = new Map([['x', 3], ['y', 1]]);
	assert.deepEqual(fitColumns(cols, 4, current).map((c) => c.label), ['X 3', 'X 4', 'Y 1', 'Y 2']);
	assert.deepEqual(fitColumns(cols, 6, current).map((c) => c.label), ['X 2', 'X 3', 'X 4', 'X 5', 'Y 1', 'Y 2']);
	// Too little space: still one column per duty type.
	assert.deepEqual(fitColumns(cols, 1, current).map((c) => c.label), ['X 3', 'Y 1']);
	assert.equal(fitColumns(cols, 10, current).length, 7);
});

test('rows: players, then inactive, then coaches/staff – each alphabetically', () => {
	const rows = rowsOf([
		member('zoe'),
		member('tom', [], ['coach']),
		member('ben', [], ['inactive']),
		member('anna', [], ['player', 'treasurer']),
		member('alf', [], ['staff', 'treasurer']),
		member('carl', [], []),
		member('dirk', [], ['player', 'inactive'])
	]);
	assert.deepEqual(rows.map((m) => m.id), ['anna', 'carl', 'zoe', 'ben', 'dirk', 'alf', 'tom']);
});

test('role labels list every role', () => {
	assert.equal(roleLabels(member('x', [], ['coach', 'treasurer'])), 'Trainer, Kassenwart');
	assert.equal(roleLabels(member('y', [], ['player', 'treasurer']), ['player']), 'Kassenwart');
});

test('inactive members are listed but do not count as open', () => {
	const rows = rowsOf(members);
	assert.ok(rows.some((m) => m.id === 'ex'));
	const leibchen1 = columnsOf(types, checks).find((c) => c.label === 'Leibchen 1')!;
	const status = columnStatus(leibchen1, rows, indexChecks(checks));
	assert.equal(status.open.some((m) => m.id === 'ex'), false);
});

test('excluded members do not count for a column', () => {
	const rows = rowsOf(members);
	const index = indexChecks(checks);
	const trikots1 = columnsOf(types, checks).find((c) => c.label === 'Trikots 1')!;
	assert.equal(isExcluded(rows.find((m) => m.id === 'aaron')!, 'trikots'), true);
	assert.deepEqual(columnStatus(trikots1, rows, index), { done: 3, total: 3, open: [] });
	const leibchen1 = columnsOf(types, checks).find((c) => c.label === 'Leibchen 1')!;
	const status = columnStatus(leibchen1, rows, index);
	assert.equal(status.total, 6);
	assert.deepEqual(status.open.map((m) => m.id).sort(), ['benni', 'julius', 'samu']);
});

test('current round is the oldest round with open boxes', () => {
	const rows = rowsOf(members);
	const index = indexChecks(checks);
	assert.equal(currentRound(types[0], rows, checks, index), 2); // Trikots 1 is complete
	assert.equal(currentRound(types[1], rows, checks, index), 1); // Leibchen 1 still open
	assert.ok(index.has(cellKey('alex', 'trikots', 2)));
});

test('Merkliste: no columns, only the people on it (oldest first)', () => {
	const beer = { id: 'beer', name: 'Bier offen', icon: '', sort: 3, rounds: 1, kind: 'list' } as DutyType;
	const shirts = { id: 'shirts', name: 'Trikots', icon: '', sort: 1, rounds: 2 } as DutyType;
	assert.deepEqual(
		columnsOf([beer, shirts], []).map((c) => c.label),
		['Trikots 1', 'Trikots 2']
	);
	const ms = [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Carl' }] as Member[];
	const checks = [
		{ id: '1', duty_type: 'beer', member: 'b', round: 1, done_at: '2026-11-20 10:00:00.000Z' },
		{ id: '2', duty_type: 'beer', member: 'a', round: 1, done_at: '2026-10-01 10:00:00.000Z' },
		{ id: '3', duty_type: 'shirts', member: 'c', round: 1, done_at: '2026-10-01 10:00:00.000Z' }
	] as DutyCheck[];
	assert.deepEqual(
		listEntries(beer, checks, ms).map((x) => x.member.name),
		['Anna', 'Ben']
	);
});

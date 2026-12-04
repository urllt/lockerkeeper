// Run with: npm test (from the repository root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignable, countdown, deadlineOf, followingUpdates, monthGrid, seriesDates, summarize, taskNames, tasksOf, timesError, timesOf, timesOn } from './events.ts';

const noDeadline = { deadlineMode: 'none' as const, deadlineHours: 24, deadlineWeekday: 3, deadlineTime: '20:00' };
const hoursBefore = (h: number) => ({ ...noDeadline, deadlineMode: 'hours' as const, deadlineHours: h });
import type { Attendance, EventTask, Member, TeamEvent } from './types.ts';

process.env.TZ = 'Europe/Berlin';
const base = { created: '', updated: '', team: 't' };

test('times of one event incl. deadline', () => {
	const t = timesOn('2026-12-03', { date: '2026-12-03', meet: '19:45', start: '20:00', end: '21:30', ...hoursBefore(24) });
	assert.equal(t.start, '2026-12-03 19:00:00.000Z'); // 20:00 Berlin = 19:00 UTC
	assert.equal(t.meet, '2026-12-03 18:45:00.000Z');
	assert.equal(t.end, '2026-12-03 20:30:00.000Z');
	assert.equal(t.deadline, '2026-12-02 19:00:00.000Z');
	const noExtras = timesOn('2026-12-03', { date: '2026-12-03', meet: '', start: '20:00', end: '', ...noDeadline });
	assert.deepEqual([noExtras.meet, noExtras.end, noExtras.deadline], ['', '', '']);
});

test('the end must be after the begin, the meeting time not after it', () => {
	const base = { date: '2026-12-03', meet: '', start: '20:00', end: '', ...noDeadline };
	assert.equal(timesError({ ...base, end: '21:30' }), null);
	assert.match(timesError({ ...base, end: '20:00' }) ?? '', /Ende/);
	assert.match(timesError({ ...base, end: '00:30' }) ?? '', /Ende/);
	assert.match(timesError({ ...base, meet: '20:15' }) ?? '', /Treffen/);
});

test('series dates: weekly and every two weeks until an end date', () => {
	assert.deepEqual(seriesDates('2026-12-03', 'weekly', '2026-12-24'), ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24']);
	assert.deepEqual(seriesDates('2026-12-03', 'biweekly', '2026-12-31'), ['2026-12-03', '2026-12-17', '2026-12-31']);
	assert.deepEqual(seriesDates('2026-12-03', 'none', '2026-12-31'), ['2026-12-03']);
	// across the change to summer time the local time stays the same
	const spring = seriesDates('2027-03-25', 'weekly', '2027-04-01');
	const times = spring.map((d) => timesOn(d, { date: d, meet: '', start: '20:00', end: '', ...noDeadline }).start);
	assert.deepEqual(times, ['2027-03-25 19:00:00.000Z', '2027-04-01 18:00:00.000Z']);
});

const ev = (id: string, date: string, series = 's1'): TeamEvent => ({
	...base, id, title: 'Training', kind: 'training', start: `${date} 19:00:00.000Z`, meet: '', end: '', deadline: '',
	series, notes: '', location: 'Halle', home: false, default_answer: ''
});

test('"this and all following" keeps each day and applies new times', () => {
	const events = [ev('a', '2026-12-03'), ev('b', '2026-12-10'), ev('c', '2026-12-17'), ev('x', '2026-12-10', 's2')];
	const ups = followingUpdates(events, events[1], { title: 'Training neu', kind: 'training', location: 'Halle 2', notes: '', default_answer: 'yes' },
		{ date: '2026-12-10', meet: '19:30', start: '19:45', end: '21:15', ...hoursBefore(12) });
	assert.deepEqual(ups.map((u) => u.id), ['b', 'c']);
	assert.equal(ups[1].start, '2026-12-17 18:45:00.000Z');
	assert.equal(ups[1].deadline, '2026-12-17 06:45:00.000Z');
	assert.equal(ups[1].location, 'Halle 2');
});

test('form values from an event', () => {
	const e = { ...ev('a', '2026-12-03'), meet: '2026-12-03 18:45:00.000Z', deadline: '2026-12-02 19:00:00.000Z' };
	assert.deepEqual(timesOf(e), { date: '2026-12-03', meet: '19:45', start: '20:00', end: '', ...hoursBefore(24) });
	// 92 hours (imported game: Wednesday 20:00 before Sunday 16:00) → weekday + time
	const game = { ...ev('g', '2026-12-06'), start: '2026-12-06 15:00:00.000Z', deadline: '2026-12-02 19:00:00.000Z' };
	assert.deepEqual(timesOf(game), { date: '2026-12-06', meet: '', start: '16:00', end: '', ...noDeadline, deadlineMode: 'weekday', deadlineWeekday: 3, deadlineTime: '20:00' });
	assert.equal(timesOf({ ...e, deadline: '' }).deadlineMode, 'none');
});

test('deadline on a fixed weekday before the event', () => {
	const rule = { ...noDeadline, deadlineMode: 'weekday' as const, deadlineWeekday: 3, deadlineTime: '20:00' };
	const iso = (d: Date | null) => d?.toISOString();
	assert.equal(iso(deadlineOf(new Date('2026-12-05T16:00'), rule)), new Date('2026-12-02T20:00').toISOString()); // Sat → Wed
	assert.equal(iso(deadlineOf(new Date('2026-12-09T21:00'), rule)), new Date('2026-12-09T20:00').toISOString()); // Wed 21:00 → same day
	assert.equal(iso(deadlineOf(new Date('2026-12-09T19:30'), rule)), new Date('2026-12-02T20:00').toISOString()); // Wed 19:30 → week before
	// series: every training gets its own Wednesday
	const t = timesOn('2026-12-12', { date: '2026-12-12', meet: '', start: '14:00', end: '', ...rule });
	assert.equal(t.deadline, '2026-12-09 19:00:00.000Z');
});

test('countdown texts', () => {
	const now = Date.UTC(2026, 11, 2, 8, 0);
	assert.equal(countdown(now + (10 * 60 + 40) * 60000, now), 'noch 10 Std. 40 Min.');
	assert.equal(countdown(now + (26 * 60) * 60000, now), 'noch 1 Tag 2 Std.');
	assert.equal(countdown(now + 30000, now), 'noch 1 Min.');
	assert.equal(countdown(now - 1, now), null);
});

test('answer summary: inactive members without answer are not listed as open', () => {
	const m = (id: string, roles: Member['roles'] = ['player']): Member => ({ ...base, id, name: id, roles, excluded_duty_types: [] });
	const members = [m('anna'), m('ben'), m('carl'), m('dora', ['inactive'])];
	const att: Attendance[] = [
		{ ...base, id: '1', event: 'e', member: 'anna', status: 'yes', answered_by: '' },
		{ ...base, id: '2', event: 'e', member: 'ben', status: 'no', answered_by: '' },
		{ ...base, id: '3', event: 'other', member: 'carl', status: 'yes', answered_by: '' }
	];
	const s = summarize('e', members, att);
	assert.deepEqual([s.yes, s.maybe, s.no, s.open].map((l) => l.map((x) => x.id)), [['anna'], [], ['ben'], ['carl']]);
	// "everybody is in by default": carl counts as yes (automatically), inactive dora still not
	const d = summarize('e', members, att, 'yes');
	assert.deepEqual([d.yes, d.no, d.open, d.auto].map((l) => l.map((x) => x.id)), [['anna', 'carl'], ['ben'], [], ['carl']]);
	// "everybody is out by default": carl counts as no (automatically)
	const n = summarize('e', members, att, 'no');
	assert.deepEqual([n.yes, n.no, n.open, n.auto].map((l) => l.map((x) => x.id)), [['anna'], ['ben', 'carl'], [], ['carl']]);
});

test('month grid starts on Monday', () => {
	const weeks = monthGrid(2026, 11); // December 2026 starts on a Tuesday
	assert.equal(weeks[0][0], null);
	assert.equal(weeks[0][1]?.getDate(), 1);
	assert.equal(weeks.flat().filter(Boolean).length, 31);
});

test('event tasks: order, suggestions, who can take them', () => {
	const task = (id: string, event: string, name: string, sort = 0, created = id): EventTask => ({ ...base, id, created, event, name, member: '', sort });
	const tasks = [task('c', 'e1', 'Kasse', 1), task('a', 'e1', 'Thekendienst'), task('b', 'e1', 'Thekendienst'), task('d', 'e2', 'Thekendienst ')];
	assert.deepEqual(tasksOf('e1', tasks).map((t) => t.id), ['a', 'b', 'c']);
	assert.deepEqual(taskNames(tasks), ['Thekendienst', 'Kasse']);
	const m = (id: string, roles: Member['roles']): Member => ({ ...base, id, name: id, roles, excluded_duty_types: [], excluded_contributions: [] }) as Member;
	assert.deepEqual(assignable([m('Zoe', ['player']), m('Ina', ['player', 'inactive']), m('Al', ['coach'])]).map((x) => x.id), ['Zoe', 'Al']);
});

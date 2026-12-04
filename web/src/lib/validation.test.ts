import { test } from 'node:test';
import assert from 'node:assert/strict';
import { absenceProblem, codeDigits, MSG, teamCodeOf, teamCodeProblem } from './validation.ts';

const existing = [{ id: 'a1', member: 'ben', from: '2026-12-10 00:00:00.000Z', to: '2026-12-20 00:00:00.000Z' }];

test('absence: "bis" before "von" is wrong', () => {
	assert.deepEqual(absenceProblem({ member: 'ben', from: '2026-12-05', to: '2026-12-01' }, [], null, 'Ben'), {
		field: 'to',
		message: MSG.ABSENCE_TO_BEFORE_FROM
	});
});

test('absence: overlapping periods of the same member are wrong, others are fine', () => {
	assert.match(absenceProblem({ member: 'ben', from: '2026-12-18', to: '2026-12-24' }, existing, null, 'Ben')?.message ?? '', /Ben ist/);
	assert.equal(absenceProblem({ member: 'ben', from: '2026-12-21', to: '2026-12-24' }, existing, null, 'Ben'), null);
	assert.equal(absenceProblem({ member: 'anna', from: '2026-12-12', to: '2026-12-14' }, existing, null, 'Anna'), null);
	// editing the same absence is no overlap with itself
	assert.equal(absenceProblem({ member: 'ben', from: '2026-12-12', to: '2026-12-22' }, existing, 'a1', 'Ben'), null);
});

test('handball.net team links', async () => {
	const { isHandballNetTeam } = await import('./validation.ts');
	assert.equal(isHandballNetTeam('https://www.handball.net/team/74734'), true);
	assert.equal(isHandballNetTeam('https://www.handball.net/team/74734?season_id=2627&phaseId=14029'), true);
	assert.equal(isHandballNetTeam('webcal://www.handball.net/kalender/team/74734.ics'), true);
	assert.equal(isHandballNetTeam('74734'), true);
	assert.equal(isHandballNetTeam('https://www.handball.net/club/1rz94gz'), false);
	assert.equal(isHandballNetTeam('https://example.com/team/1'), false);
});

test('login code: only the digits count', () => {
	assert.equal(codeDigits('033145'), '033145');
	assert.equal(codeDigits('033145 '), '033145');
	assert.equal(codeDigits(' 033 145\n'), '033145');
	assert.equal(codeDigits('​033145'), '033145');
	assert.equal(codeDigits('0331'), '0331');
	assert.equal(codeDigits('0331459'), '033145');
});

test('team code: typed text becomes a valid code', () => {
	assert.equal(teamCodeOf(' Waldsee Männer_1 '), 'waldsee-maenner-1');
	assert.equal(teamCodeOf('TG-Waldsee!'), 'tg-waldsee');
	assert.equal(teamCodeOf('3vsk3scpfjx2n863'), '3vsk3scpfjx2n863');
});

test('team code: length and format', () => {
	assert.equal(teamCodeProblem('waldsee-herren1'), null);
	assert.equal(teamCodeProblem('3vsk3scpfjx2n863'), null);
	assert.equal(teamCodeProblem('kurz'), MSG.TEAM_CODE_LENGTH);
	assert.equal(teamCodeProblem('x'.repeat(41)), MSG.TEAM_CODE_LENGTH);
	assert.equal(teamCodeProblem('-waldsee-h1'), MSG.TEAM_CODE_FORMAT);
	assert.equal(teamCodeProblem('waldsee--h1'), MSG.TEAM_CODE_FORMAT);
	assert.equal(teamCodeProblem('waldsee-h1-'), MSG.TEAM_CODE_FORMAT);
});

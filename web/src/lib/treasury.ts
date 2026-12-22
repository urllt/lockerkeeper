// Pure logic for the team fund ("Kasse"). No API code, so it can be unit tested.
import { counts, rowsOf } from './checklist.ts';
import type { Contribution, Member, Penalty, Transaction, TransactionCategory } from './types.ts';

export const categoryLabel: Record<TransactionCategory, string> = {
	contribution: 'Beitrag',
	penalty: 'Strafe',
	income: 'Einnahme',
	expense: 'Ausgabe'
};

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
/** 12.5 → "12,50 €" */
export const euro = (n: number) => euroFormat.format(n || 0);
/** 12.5 → "+12,50 €", -3 → "−3,00 €" */
export const euroSigned = (n: number) => (n < 0 ? '−' : '+') + euroFormat.format(Math.abs(n || 0));

/** Typed amount "12,50", "12,50 €" or "1.234,50" → 12.5 / 1234.5 – always positive, 0 if it isn't a number. */
export function parseEuro(value: string | number): number {
	let s = String(value).replace(/[\s€]/g, '');
	if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
	return Math.abs(Number(s)) || 0;
}

/** Shown when a typed amount can't be read (or is 0). */
export const AMOUNT_PROBLEM = 'Bitte einen Betrag eingeben, z. B. 12,50.';

/** Rounds to cents to avoid floating point noise. */
const cents = (n: number) => Math.round(n * 100) / 100;

export function totals(transactions: Transaction[]) {
	let income = 0;
	let expenses = 0;
	for (const t of transactions) {
		if (t.amount >= 0) income += t.amount;
		else expenses += -t.amount;
	}
	return { balance: cents(income - expenses), income: cents(income), expenses: cents(expenses) };
}

/** Non-monetary fines (e.g. "Kuchen mitbringen") have no amount and are marked done instead of paid. */
export const isMonetary = (p: { amount: number }) => (p.amount || 0) > 0;

export const penaltyKindLabel = { money: 'Geldstrafe', other: 'Sachstrafe' } as const;

/** penalty id → its payment */
export function penaltyPayments(transactions: Transaction[]) {
	const map = new Map<string, Transaction>();
	for (const t of transactions) if (t.penalty) map.set(t.penalty, t);
	return map;
}

/** `${contributionId}|${memberId}` → payment */
export const contributionKey = (contributionId: string, memberId: string) => `${contributionId}|${memberId}`;
export function contributionPayments(transactions: Transaction[]) {
	const map = new Map<string, Transaction>();
	for (const t of transactions) if (t.contribution && t.member) map.set(contributionKey(t.contribution, t.member), t);
	return map;
}

export const isExempt = (m: Member, contributionId: string) => (m.excluded_contributions ?? []).includes(contributionId);

/** Who still has to pay a contribution (inactive and exempt members don't count). */
export function contributionStatus(c: Contribution, members: Member[], payments: Map<string, Transaction>) {
	const due = rowsOf(members).filter((m) => counts(m) && !isExempt(m, c.id));
	const open = due.filter((m) => !payments.has(contributionKey(c.id, m.id)));
	return {
		paid: due.length - open.length,
		total: due.length,
		open,
		openAmount: cents(open.length * c.amount)
	};
}

/** Open (unpaid) fines and contributions per member. */
export function openPerMember(
	members: Member[],
	penalties: Penalty[],
	contributions: Contribution[],
	transactions: Transaction[]
) {
	const paidPenalties = penaltyPayments(transactions);
	const paidContributions = contributionPayments(transactions);
	const result = new Map<string, { penalties: number; contributions: number }>();
	const add = (id: string, key: 'penalties' | 'contributions', amount: number) => {
		const entry = result.get(id) ?? { penalties: 0, contributions: 0 };
		entry[key] = cents(entry[key] + amount);
		result.set(id, entry);
	};
	for (const p of penalties) if (isMonetary(p) && !paidPenalties.has(p.id)) add(p.member, 'penalties', p.amount);
	for (const c of contributions) {
		for (const m of contributionStatus(c, members, paidContributions).open) add(m.id, 'contributions', c.amount);
	}
	return result;
}

/** Fine still open: money not paid yet, or a non-monetary fine not done yet. */
const isOpenFine = (p: Penalty, paid: Map<string, Transaction>) => (isMonetary(p) ? !paid.has(p.id) : !p.done_at);

/**
 * Open fines per person: money (sum) and non-monetary fines (titles) – people with the most
 * money first, then by name.
 */
/**
 * Short name of a non-monetary fine for overviews: what has to be done (the catalogue description,
 * e.g. "Kasten Bier") when that is short – a longer explanation doesn't fit, then the fine's title.
 */
export function fineWhat(title: string, description = '') {
	const what = description.trim();
	return what && what.length <= 40 && !what.includes('\n') ? what : title;
}

/**
 * Open fines per person: the money sum and the non-monetary fines. `whatOf` names a non-monetary
 * fine by what has to be done (the catalogue description, e.g. "Kasten Bier") – not by its reason
 * ("Bier umgeworfen"); without a description the fine's title.
 */
export function openFinesByMember<P extends Penalty>(
	members: Member[],
	penalties: P[],
	transactions: Transaction[],
	whatOf: (p: P) => string = (p) => p.title
) {
	const money = openPerMember(members, penalties, [], transactions);
	const paid = penaltyPayments(transactions);
	const other = new Map<string, string[]>();
	for (const p of penalties) {
		if (!isMonetary(p) && isOpenFine(p, paid)) other.set(p.member, [...(other.get(p.member) ?? []), whatOf(p).trim() || p.title]);
	}
	const name = new Map(members.map((m) => [m.id, m.name]));
	const ids = new Set([...[...money].filter(([, v]) => v.penalties > 0).map(([id]) => id), ...other.keys()]);
	return [...ids]
		.map((id) => ({ id, name: name.get(id) ?? '?', amount: money.get(id)?.penalties ?? 0, other: other.get(id) ?? [] }))
		.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'de'));
}

/**
 * "Meine Übersicht" of one person: open fines, every contribution with its state, payments,
 * what is still to pay and what was paid so far. `payments` are the bookings to list (all
 * bookings in the login area, the public ones on the team link).
 */
export function memberOverview<P extends Penalty>(
	member: Member,
	fund: { penalties: P[]; contributions: Contribution[]; transactions: Transaction[] },
	payments: Transaction[]
) {
	const paidFines = penaltyPayments(fund.transactions);
	const paidContributions = contributionPayments(fund.transactions);
	const openFines = fund.penalties.filter((p) => p.member === member.id && isOpenFine(p, paidFines));
	const contributions = fund.contributions.map((c) => ({
		c,
		exempt: isExempt(member, c.id),
		paid: paidContributions.get(contributionKey(c.id, member.id))
	}));
	const myPayments = payments.filter((t) => t.member === member.id);
	return {
		openFines,
		contributions,
		payments: myPayments,
		openMoney:
			openFines.filter(isMonetary).reduce((s, p) => s + p.amount, 0) +
			contributions.filter((x) => !x.exempt && !x.paid).reduce((s, x) => s + x.c.amount, 0),
		paidTotal: myPayments.reduce((s, t) => s + t.amount, 0)
	};
}

/** Sum of all open fines and contributions. */
export function openTotals(members: Member[], penalties: Penalty[], contributions: Contribution[], transactions: Transaction[]) {
	let pen = 0;
	let con = 0;
	for (const v of openPerMember(members, penalties, contributions, transactions).values()) {
		pen += v.penalties;
		con += v.contributions;
	}
	return { penalties: cents(pen), contributions: cents(con) };
}

/** CSV export of transactions (semicolon separated, as Excel in Germany expects). */
export function transactionsCsv(transactions: Transaction[], memberName: (id: string) => string) {
	const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
	const lines = [['Datum', 'Art', 'Beschreibung', 'Mitglied', 'Betrag', 'Gebucht von'].join(';')];
	for (const t of transactions) {
		lines.push(
			[
				t.date.slice(0, 10),
				categoryLabel[t.category],
				esc(t.description),
				esc(t.member ? memberName(t.member) : ''),
				t.amount.toFixed(2).replace('.', ','),
				esc(t.booked_by)
			].join(';')
		);
	}
	return lines.join('\r\n');
}

/**
 * Fine by minutes late: every started block costs `rate`.
 * 7 minutes, 5 € per started 5 minutes → 2 blocks → 10 €.
 */
export function lateFine(minutes: number, perMinutes: number, rate: number) {
	const blocks = minutes > 0 && perMinutes > 0 ? Math.ceil(minutes / perMinutes) : 0;
	return { blocks, amount: cents(blocks * rate) };
}

/** "5,00 € pro angefangene 5 Min." or "2,00 €" */
export const fineRateLabel = (t: { amount: number; per_minutes?: number }) =>
	t.per_minutes ? `${euro(t.amount)} pro angefangene ${t.per_minutes} Min.` : euro(t.amount);

export interface BaseRecord {
	id: string;
	created: string;
	updated: string;
}

export interface Team extends BaseRecord {
	name: string;
	public_key: string;
	/** Preset of the default answer for new trainings. */
	default_answer_training?: DefaultAnswer;
	/** Team link (no login) shows all open contributions and fines. */
	public_fund?: boolean;
	/** TEMPORARY: team link also shows the balance and all bookings (until everybody can log in). */
	public_ledger?: boolean;
}

export interface Member extends BaseRecord {
	team: string;
	name: string;
	/** Any combination of roles; none = player. Inactive members are shown faded and don't count. */
	roles: MemberRole[];
	/** Duty types this member doesn't take part in (empty cells in the checklist). */
	excluded_duty_types: string[];
	/** Contributions this member doesn't have to pay. Only visible to coach/treasurer logins. */
	excluded_contributions?: string[];
}

export type MemberRole = 'player' | 'inactive' | 'coach' | 'staff' | 'treasurer';

export interface DutyType extends BaseRecord {
	team: string;
	name: string;
	icon: string;
	sort: number;
	/** Number of rounds (columns) in the checklist. */
	rounds: number;
	/** '' / 'rotation': everybody in turn. 'list': a Merkliste – only who is on it, e.g. "Bier offen". */
	kind?: '' | 'rotation' | 'list';
}

export type EventKind = 'game' | 'training' | 'other';

export interface TeamEvent extends BaseRecord {
	team: string;
	title: string;
	kind: EventKind;
	/** Begin */
	start: string;
	/** Meeting time (optional, '' if not set) */
	meet: string;
	/** End (optional) */
	end: string;
	/** Response deadline (optional): afterwards only the coach can change answers. */
	deadline: string;
	/** Shared id of repeated events ('' for single events). */
	series: string;
	notes: string;
	/** Place and/or address in one line, e.g. "Sporthalle am Park, Parkstraße 5, 67059 Ludwigshafen" */
	location: string;
	home: boolean;
	/** Members without an own answer count as yes (opt-out) or no (opt-in); '' = nobody. */
	default_answer: DefaultAnswer;
	/** Imported game (handball.net): id of the game in the schedule, '' for own events. */
	import_uid?: string;
	/** Imported game that is no longer in the schedule (cancelled or moved?). */
	import_gone?: boolean;
}

/** A task at an event, e.g. "Thekendienst" – the Trainer adds it, players can take open ones. */
export interface EventTask extends BaseRecord {
	team: string;
	event: string;
	name: string;
	/** '' = still open */
	member: string;
	sort: number;
}

export type AttendanceStatus = 'yes' | 'maybe' | 'no';

/** Answer of a member for an event – visible to the whole team. */
export interface Attendance extends BaseRecord {
	team: string;
	event: string;
	member: string;
	status: AttendanceStatus;
	answered_by: string;
}

/** Reason for an answer – only visible to the person, Trainer and Betreuer. */
export interface AttendanceReason {
	id: string;
	event: string;
	member: string;
	reason: string;
}

/** One ticked box in the checklist: member did duty X in round N. */
export interface DutyCheck extends BaseRecord {
	team: string;
	duty_type: string;
	member: string;
	round: number;
	done_at: string;
	note: string;
	/** Name of the staff member who ticked it (set by the server). */
	checked_by: string;
}

export interface AuditChange {
	field: string;
	label: string;
	from: string;
	to: string;
}

/** Entry of the change log ("Protokoll"), written by the server only. */
export interface AuditEntry {
	id: string;
	created: string;
	team: string;
	actor: string;
	actor_name: string;
	actor_role: string;
	action: 'create' | 'update' | 'delete';
	collection: string;
	record_id: string;
	summary: string;
	changes: AuditChange[] | null;
}

/** Login account. What it may do depends only on the role ticks of the linked member. */
export interface StaffUser extends BaseRecord {
	email: string;
	name: string;
	status: 'pending' | 'approved';
	/** Linked member in the team list (its role ticks define the permissions). */
	member: string;
	team: string;
	avatar: string;
	verified: boolean;
	/** E-mail notifications switched off (on by default). */
	no_vote_mails?: boolean;
	no_penalty_mails?: boolean;
	/** Push notifications switched off (on by default, for the devices that allowed them). */
	no_vote_push?: boolean;
	no_penalty_push?: boolean;
	/** Trainer: no mail / push about new login requests. */
	no_request_mails?: boolean;
	no_request_push?: boolean;
	/** Chose an own password (until then: e-mail codes only, first password without the old one). */
	has_password?: boolean;
	expand?: { team?: Team };
}

/**
 * Link of an account to a team (an account can be in several teams). Trainers see the logins of
 * their team through these; name and e-mail are copies from the account.
 */
export interface Membership extends BaseRecord {
	user: string;
	team: string;
	/** The name in this team's list – its role ticks are the rights in this team. */
	member: string;
	status: 'pending' | 'approved';
	name: string;
	email: string;
}

/** Guest player at a training or game (added by the Trainer, not in the member list). */
export interface EventGuest extends BaseRecord {
	team: string;
	event: string;
	name: string;
	note: string;
}

/** "Meine Teams" (GET /api/lockerkeeper/my-teams). */
export interface MyTeam {
	id: string;
	team: string;
	name: string;
	status: 'pending' | 'approved';
	active: boolean;
}

// ---- Team fund ("Kasse") – only coach and treasurer logins can read or change it ----

export type PenaltyKind = 'money' | 'other';

/** Entry of the fines catalogue. Non-monetary fines ("other") have amount 0. */
export interface PenaltyType extends BaseRecord {
	team: string;
	name: string;
	kind: PenaltyKind | '';
	amount: number;
	/** Free text, e.g. what exactly a non-monetary fine means. */
	description: string;
	/** > 0: `amount` is per started block of this many minutes late (e.g. 5 € per started 5 min). */
	per_minutes?: number;
}

export interface Penalty extends BaseRecord {
	team: string;
	member: string;
	penalty_type: string;
	title: string;
	/** 0 = non-monetary fine (marked done instead of paid) */
	amount: number;
	date: string;
	note: string;
	/** When a non-monetary fine was done. */
	done_at: string;
	/** Minutes late the amount was calculated from (0 = fixed amount). */
	minutes?: number;
}

export interface Contribution extends BaseRecord {
	team: string;
	name: string;
	amount: number;
	due: string;
}

export type TransactionCategory = 'contribution' | 'penalty' | 'income' | 'expense';

/** Money in (amount > 0) or out (amount < 0) of the team fund. */
export interface Transaction extends BaseRecord {
	team: string;
	date: string;
	amount: number;
	category: TransactionCategory;
	description: string;
	member: string;
	penalty: string;
	contribution: string;
	booked_by: string;
}

export type AbsenceKind = 'away' | 'injured' | 'sick' | 'other';

/**
 * Absence / injury: whole days from–to. The whole team sees who is away when; kind and note
 * only the person, Trainer and Betreuer (for everybody else the server sends kind '').
 */
export interface Absence extends BaseRecord {
	team: string;
	member: string;
	kind: AbsenceKind | '';
	from: string;
	to: string;
	note: string;
	created_by: string;
}

/** Default answer of an event: '' = everybody answers themselves. */
export type DefaultAnswer = '' | 'yes' | 'no';

/** Game schedule import from handball.net with the rules for all imported games (one per team). */
export interface GameImport extends BaseRecord {
	team: string;
	url: string;
	deadline_mode: '' | 'weekday' | 'hours';
	/** 1 = Monday … 7 = Sunday */
	deadline_weekday: number;
	deadline_time: string;
	deadline_hours: number;
	home_meet_minutes: number;
	default_answer: DefaultAnswer;
	team_name: string;
	last_run: string;
	last_result: string;
	last_error: string;
}

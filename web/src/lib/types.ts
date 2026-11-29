export interface BaseRecord {
	id: string;
	created: string;
	updated: string;
}

export interface Team extends BaseRecord {
	name: string;
	public_key: string;
}

export interface Member extends BaseRecord {
	team: string;
	name: string;
	active: boolean;
}

export interface DutyType extends BaseRecord {
	team: string;
	name: string;
	icon: string;
	sort: number;
}

export type EventKind = 'game' | 'training' | 'other';

export interface TeamEvent extends BaseRecord {
	team: string;
	title: string;
	kind: EventKind;
	start: string;
	location: string;
	home: boolean;
}

export type DutyStatus = 'planned' | 'done';

export interface Duty extends BaseRecord {
	team: string;
	event: string;
	duty_type: string;
	member: string;
	status: DutyStatus;
	note: string;
}

export interface StaffUser extends BaseRecord {
	email: string;
	name: string;
	role: 'coach' | 'treasurer';
	team: string;
}

export interface PlannedDuty {
	event: string;
	duty_type: string;
	member: string;
}

// Route parameter matchers.
import { defineParams } from '@sveltejs/kit/params';

export const params = defineParams({
	/** Sub-views of the events page: /events (list), /events/calendar, /events/absences. */
	eventview: (param) => (param === 'calendar' || param === 'absences' ? param : undefined)
});

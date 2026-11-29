/**
 * Fair duty rotation – pure logic, no PocketBase APIs, so it can be unit tested
 * with Node (see backend/tests) and required from pb_hooks.
 *
 * For every target event (oldest first) and every requested duty type that is not
 * assigned yet, the member who did this duty *longest ago* is picked (never = first).
 * Ties are broken by: fewest duties of this type, fewest duties overall, name.
 * A member gets at most one duty per event, as long as somebody else is available.
 */

/**
 * @typedef {{ id: string, name: string, active: boolean }} Member
 * @typedef {{ id: string, start: string }} Event   start: ISO-ish date string
 * @typedef {{ event: string, duty_type: string, member: string }} Duty
 *
 * @param {{
 *   members: Member[],
 *   events: Event[],          // all events of the team (used for history)
 *   duties: Duty[],           // all existing duties of the team
 *   targetEventIds: string[], // events that should get duties
 *   dutyTypeIds: string[],    // duty types to fill
 * }} input
 * @returns {Duty[]} new duties to create
 */
function planRotation(input) {
  const members = input.members.filter((m) => m.active);
  if (members.length === 0) return [];

  const eventStart = {};
  for (const e of input.events) eventStart[e.id] = toTime(e.start);

  // History per member: last time per duty type and counts.
  const stats = {};
  for (const m of members) stats[m.id] = { last: {}, perType: {}, total: 0 };

  const taken = {}; // `${event}|${type}` -> true
  const busy = {}; // `${event}|${member}` -> true

  const record = (d) => {
    taken[d.event + "|" + d.duty_type] = true;
    busy[d.event + "|" + d.member] = true;
    const s = stats[d.member];
    if (!s) return; // inactive or deleted member
    const t = eventStart[d.event];
    if (t !== undefined && (s.last[d.duty_type] === undefined || t > s.last[d.duty_type])) {
      s.last[d.duty_type] = t;
    }
    s.perType[d.duty_type] = (s.perType[d.duty_type] || 0) + 1;
    s.total++;
  };
  input.duties.forEach(record);

  const targets = input.targetEventIds
    .filter((id) => eventStart[id] !== undefined)
    .sort((a, b) => eventStart[a] - eventStart[b]);

  const planned = [];
  for (const eventId of targets) {
    for (const typeId of input.dutyTypeIds) {
      if (taken[eventId + "|" + typeId]) continue;

      const free = members.filter((m) => !busy[eventId + "|" + m.id]);
      const candidates = free.length > 0 ? free : members;
      candidates.sort((a, b) => compare(stats[a.id], stats[b.id], typeId) || a.name.localeCompare(b.name));

      const duty = { event: eventId, duty_type: typeId, member: candidates[0].id };
      record(duty);
      planned.push(duty);
    }
  }
  return planned;
}

function compare(a, b, typeId) {
  const la = a.last[typeId] === undefined ? -Infinity : a.last[typeId];
  const lb = b.last[typeId] === undefined ? -Infinity : b.last[typeId];
  if (la !== lb) return la < lb ? -1 : 1;
  const ca = a.perType[typeId] || 0;
  const cb = b.perType[typeId] || 0;
  if (ca !== cb) return ca - cb;
  return a.total - b.total;
}

/** Accepts PocketBase dates ("2026-01-31 18:00:00.000Z") and ISO strings. */
function toTime(value) {
  return new Date(String(value).replace(" ", "T")).getTime();
}

module.exports = { planRotation, toTime };

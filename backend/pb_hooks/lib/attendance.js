/**
 * Rules for answering an event (pure logic, unit tested in backend/tests).
 *
 * - status: yes | maybe | no
 * - a reason is required for "maybe" and "no", optional for "yes" – except when a coach
 *   answers for somebody else
 * - members answer for themselves until the deadline (or, without deadline, until the start);
 *   a coach can answer for anybody at any time
 */

const STATUS_LABEL = { yes: "Zusage", maybe: "Unsicher", no: "Absage" };

function toTime(value) {
  return value ? new Date(String(value).replace(" ", "T")).getTime() : NaN;
}

/** @returns {string|null} error message (German) or null if the answer is allowed */
function checkAnswer({ status, reason, isCoach, isSelf, now, deadline, start }) {
  if (!STATUS_LABEL[status]) return "Ungültige Antwort.";
  const reasonRequired = status !== "yes" && !(isCoach && !isSelf);
  if (reasonRequired && !String(reason || "").trim()) {
    return "Bitte gib einen Grund an (bei „Unsicher“ und „Absage“ ist er Pflicht).";
  }
  if (String(reason || "").length > 500) return "Der Grund ist zu lang (max. 500 Zeichen).";
  if (isCoach) return null;
  if (!isSelf) return "Du kannst nur für dich selbst antworten.";
  const limit = !isNaN(toTime(deadline)) ? toTime(deadline) : toTime(start);
  if (!isNaN(limit) && now > limit) {
    return "Die Antwortfrist ist abgelaufen – jetzt kann nur noch der Trainer etwas ändern.";
  }
  return null;
}

module.exports = { checkAnswer, STATUS_LABEL, toTime };

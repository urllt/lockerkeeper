/**
 * Error messages for wrong input – the same wording as in the app (web/src/lib/validation.ts),
 * so the user always sees the same sentence, whether the browser or the server notices it.
 */
module.exports = {
  END_BEFORE_START: "„Ende“ muss nach „Beginn“ liegen.",
  MEET_AFTER_START: "„Treffen“ darf nicht nach „Beginn“ liegen.",
  ABSENCE_TO_BEFORE_FROM: "„Bis einschließlich“ darf nicht vor „von“ liegen.",
  absenceOverlap: (name) => `${name || "Diese Person"} ist in diesem Zeitraum schon abwesend eingetragen.`,
  PRIVATE_ONLY_INCOME_EXPENSE: "Nur Einnahmen und Ausgaben können vertraulich gebucht werden.",
  /** Confidential bookings: only incomes and expenses. Returns the error message or "". */
  checkPrivate(isPrivate, category) {
    return isPrivate && category !== "income" && category !== "expense" ? module.exports.PRIVATE_ONLY_INCOME_EXPENSE : "";
  },
};

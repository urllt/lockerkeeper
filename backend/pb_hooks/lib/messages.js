/**
 * Error messages for wrong input – the same wording as in the app (web/src/lib/validation.ts),
 * so the user always sees the same sentence, whether the browser or the server notices it.
 */
module.exports = {
  END_BEFORE_START: "„Ende“ muss nach „Beginn“ liegen.",
  MEET_AFTER_START: "„Treffen“ darf nicht nach „Beginn“ liegen.",
  ABSENCE_TO_BEFORE_FROM: "„Bis einschließlich“ darf nicht vor „von“ liegen.",
  absenceOverlap: (name) => `${name || "Diese Person"} ist in diesem Zeitraum schon abwesend eingetragen.`,
  TEAM_CODE_LENGTH: "Der Team-Code muss 8 bis 40 Zeichen lang sein.",
  TEAM_CODE_FORMAT: "Der Team-Code darf nur Kleinbuchstaben, Ziffern und einzelne Bindestriche enthalten (z. B. waldsee-herren1).",
  TEAM_CODE_TAKEN: "Dieser Team-Code ist schon vergeben.",
};

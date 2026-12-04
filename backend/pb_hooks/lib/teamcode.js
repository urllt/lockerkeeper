/**
 * Team code = the part after /t/ in the team link (teams.public_key). The coach can choose it;
 * the same rules as in the app (web/src/lib/validation.ts → teamCodeProblem).
 */

/** "" if the code is fine, otherwise the message. */
function teamCodeProblem(code) {
  const msg = require(`${__hooks}/lib/messages.js`);
  const c = String(code || "");
  if (c.length < 8 || c.length > 40) return msg.TEAM_CODE_LENGTH;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c)) return msg.TEAM_CODE_FORMAT;
  return "";
}

module.exports = { teamCodeProblem };

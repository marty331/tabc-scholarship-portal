/** Nothing disappears silently: every status change, admin edit, email and award adds a row. */

/** Two UUIDs joined together, which is what a private link key looks like. */
const TOKEN_PATTERN = /[0-9a-f]{8}(?:-?[0-9a-f]{4}){3}-?[0-9a-f]{12}[^0-9a-f]?[0-9a-f]{8}(?:-?[0-9a-f]{4}){3}-?[0-9a-f]{12}/gi;

/** event: {actor, action, applicantId, field, oldValue, newValue, reason}. The first two are required. */
function addHistory_(event) {
  if (!event.actor || !event.action) throw new Error('History needs an actor and an action.');
  if (TOKEN_COLUMNS.indexOf(event.field) >= 0) throw new Error('Private link keys never go in History.');
  addRow_('History', {
    eventId: Utilities.getUuid(),
    at: new Date(),
    actor: event.actor,
    applicantId: event.applicantId,
    action: event.action,
    field: event.field,
    oldValue: hideTokens_(event.oldValue),
    newValue: hideTokens_(event.newValue),
    reason: hideTokens_(event.reason),
  });
}

function hideTokens_(value) {
  return typeof value === 'string' ? value.replace(TOKEN_PATTERN, '[private link]') : value;
}

/** Decides who may use the staff project. */

function activeEmail_() {
  return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
}

function refuse_(message) {
  const err = new Error(message);
  err.refused = true;
  throw err;
}

/** Every staff function starts with this. Returns the admin's email. */
function requireAdmin_() {
  const email = activeEmail_();
  if (!email) refuse_('Your Google account could not be identified.');
  const isAdmin = readRows_('People').some(function (person) {
    return person.role === 'ADMIN' && isActive_(person.active) &&
      String(person.email).trim().toLowerCase() === email;
  });
  if (!isAdmin) refuse_('This account is not on the TABC admin list.');
  return email;
}

/**
 * For functions run from the script editor, which must work before any admin is listed.
 * The web app runs as the account that deployed it, so for any other visitor the active
 * and effective users differ and this refuses. See docs/DECISIONS.md.
 */
function requireOwner_() {
  const active = activeEmail_();
  const effective = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (!active || active !== effective) refuse_('Only the script owner can run this, from the script editor.');
  return active;
}

/** The active column may be a checkbox, TRUE or Yes. Anything else, blank included, is not active. */
function isActive_(value) {
  return ['true', 'yes'].indexOf(String(value).trim().toLowerCase()) >= 0;
}

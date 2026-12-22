/** Serves the public pages. Opening a page never changes anything. */

function doGet(e) {
  try {
    const settings = readSettings_();
    // Private links arrive in Milestone 2. Until then no link is valid.
    if (e && e.parameter && Object.keys(e.parameter).some(function (k) { return k === 'p' || k === 't'; })) {
      return messagePage_('This link does not work', 'Please check the link in your email, or contact us.',
        settings.CONTACT_EMAIL);
    }
    if (!applicationsOpen_(settings, new Date())) {
      return messagePage_('Applications are not open', 'Please check back later.', settings.CONTACT_EMAIL);
    }
    return page_('Start', 'TABC scholarship application', {
      deadline: formatDeadline_(settingDate_(settings.APPLICATIONS_CLOSE)),
      eligibility: String(settings.ELIGIBILITY_TEXT),
      permittedUses: String(settings.PERMITTED_USES_TEXT),
      contactEmail: String(settings.CONTACT_EMAIL),
    });
  } catch (err) {
    console.error(hideTokens_(String((err && err.stack) || err)));
    return messagePage_('Applications are not open', 'Please check back later.', '');
  }
}

function messagePage_(heading, message, contactEmail) {
  return page_('Message', heading, {
    heading: heading,
    message: message,
    contactEmail: String(contactEmail || '').trim(),
  });
}

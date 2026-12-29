/** Serves the public pages. Opening a page never changes anything. */

function doGet(e) {
  try {
    const parameters = (e && e.parameter) || {};
    const settings = readSettings_();
    const hasLink = parameters.p !== undefined || parameters.t !== undefined;
    const works = (parameters.p === 'apply' && findByToken_(parameters.t)) ||
      (parameters.p === 'ref' && findReference_(parameters.t, settings));
    if (hasLink && !works) {
      return messagePage_('This link does not work', 'Please check the link in your email, or contact us.',
        settings.CONTACT_EMAIL);
    }
    const now = new Date();
    if (settingProblems_(settings).length || now < settingDate_(settings.APPLICATIONS_OPEN)) {
      return messagePage_('Applications are not open', 'Please check back later.', settings.CONTACT_EMAIL);
    }
    if (parameters.p === 'ref') return page_('ReferenceForm', 'TABC scholarship reference', { token: parameters.t });
    if (hasLink) return page_('Apply', 'TABC scholarship application', { token: parameters.t });
    return page_('Start', 'TABC scholarship application', {
      // After closing, students can still get back to an application they started.
      open: applicationsOpen_(settings, now),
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

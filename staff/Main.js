/** Serves the staff pages. Opening a page never changes anything. */

function doGet(e) {
  try {
    const email = requireAdmin_();
    const parameters = (e && e.parameter) || {};
    const data = { email: email, staffUrl: requiredProperty_('STAFF_URL') };
    if (parameters.p === 'record') {
      // The page title stays general, so a student's name never lands in browser history.
      return page_('Record', 'Applicant record', Object.assign(data, { applicantId: String(parameters.id || '') }));
    }
    if (parameters.p === 'notes') return page_('Notes', 'Program notes', data);
    if (parameters.p === 'settings') {
      return page_('SettingsCheck', 'Settings check',
        Object.assign(data, { groups: settingsCheck_(), sheetUrl: spreadsheet_().getUrl() }));
    }
    if (parameters.p === 'print') {
      const request = printRequest_(parameters);
      return page_('PrintView', request.title, Object.assign(data, request));
    }
    return page_('Dashboard', 'TABC scholarship dashboard', data);
  } catch (err) {
    if (err && err.refused) return page_('Refused', 'No access', { email: activeEmail_() });
    console.error(hideTokens_(String((err && err.stack) || err)));
    return page_('Problem', 'Not working', {});
  }
}

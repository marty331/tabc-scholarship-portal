/** Serves the staff pages. Opening a page never changes anything. */

function doGet() {
  try {
    const email = requireAdmin_();
    return page_('Dashboard', 'TABC scholarship dashboard', { email: email });
  } catch (err) {
    if (err && err.refused) return page_('Refused', 'No access', { email: activeEmail_() });
    console.error(hideTokens_(String((err && err.stack) || err)));
    return page_('Problem', 'Not working', {});
  }
}

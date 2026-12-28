/** Turns an .html file into a page. Templates must print values with <?= ?>, which shows them as text. */

function page_(file, title, data) {
  const template = HtmlService.createTemplateFromFile(file);
  template.data = data;
  template.isTest = PropertiesService.getScriptProperties().getProperty('ENV') !== 'LIVE';
  return template.evaluate()
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Fills in part of a page, such as the staff menu. Values printed with <?= ?> are shown as text. */
function partial_(file, data) {
  const template = HtmlService.createTemplateFromFile(file);
  template.data = data;
  return template.evaluate().getContent();
}

/** For our own files only, such as Styles. Never pass it anything a person typed. */
function include_(file) {
  return HtmlService.createHtmlOutputFromFile(file).getContent();
}

/** Runs the work and turns any refusal or fault into a plain reply. Details go to the server log only. */
function reply_(work) {
  try {
    return work();
  } catch (err) {
    if (err && err.reply) return err.reply;
    console.error(hideTokens_(String((err && err.stack) || err)));
    return { ok: false, message: 'Something went wrong. Please wait a minute and try again.' };
  }
}

/** Refuses a request with a message the person can act on. */
function stop_(message, extra) {
  const err = new Error(message);
  err.reply = Object.assign({ ok: false, message: message }, extra);
  throw err;
}

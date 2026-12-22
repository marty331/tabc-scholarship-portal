/** Turns an .html file into a page. Templates must print values with <?= ?>, which shows them as text. */

function page_(file, title, data) {
  const template = HtmlService.createTemplateFromFile(file);
  template.data = data;
  template.isTest = PropertiesService.getScriptProperties().getProperty('ENV') !== 'LIVE';
  return template.evaluate()
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** For our own files only, such as Styles. Never pass it anything a person typed. */
function include_(file) {
  return HtmlService.createHtmlOutputFromFile(file).getContent();
}

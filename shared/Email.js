/** Sends email from the Templates tab. In TEST every message goes to TEST_INBOX. */

const TEMPLATE_KEYS = [
  'RESUME_LINK', 'SUBMITTED', 'REOPENED', 'COUNSELOR_REQUEST', 'COACH_REQUEST',
  'REFERENCE_REMINDER', 'HOLD_ALERT',
];

/**
 * Sends one email and adds a History row. A failed email never throws, so data that was
 * already saved stays saved. Returns true if it was sent.
 * context: {actor, applicantId}
 */
function sendEmail_(templateKey, to, words, context) {
  let failure = '';
  let redirected = false;
  try {
    const recipient = String(to || '').trim();
    if (!isEmail_(recipient)) {
      throw new Error('The recipient is not one valid email address.');
    }
    const template = readRows_('Templates').filter(function (row) {
      return row.key === templateKey;
    })[0];
    if (!template || !String(template.subject).trim() || !String(template.body).trim()) {
      throw new Error('The ' + templateKey + ' template is blank or missing.');
    }

    redirected = emailMode_() === 'REDIRECT';
    const subject = fillWords_(String(template.subject), words).replace(/\s+/g, ' ').trim();
    const message = {
      to: redirected ? requiredProperty_('TEST_INBOX') : recipient,
      subject: redirected ? '[TEST for ' + recipient + '] ' + subject : subject,
      body: fillWords_(String(template.body), words),
      name: 'TABC Scholarships',
    };
    const replyTo = String(readSettings_().CONTACT_EMAIL || '').trim();
    if (replyTo) message.replyTo = replyTo;
    MailApp.sendEmail(message);
  } catch (err) {
    failure = String((err && err.message) || err);
  }

  addHistory_({
    actor: context.actor,
    applicantId: context.applicantId,
    action: failure ? 'EMAIL_FAILED' : 'EMAIL_SENT',
    field: templateKey,
    newValue: String(to || ''),
    reason: failure || (redirected ? 'Redirected to TEST_INBOX' : ''),
  });
  return !failure;
}

/** Fills {{word}} in one pass, so {{link}} inside something a person typed is left alone. */
function fillWords_(text, words) {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, function (match, word) {
    if (!Object.prototype.hasOwnProperty.call(words, word)) {
      throw new Error('The template uses {{' + word + '}}, which this email does not have.');
    }
    return String(words[word]);
  });
}

function applicationLink_(token) {
  return requiredProperty_('PUBLIC_URL') + '?p=apply&t=' + token;
}

/** Emails a student the private link to their application. Returns true if it was sent. */
function sendResumeLink_(application, settings, actor) {
  return sendEmail_('RESUME_LINK', application.email, {
    applicantId: application.applicantId,
    link: applicationLink_(application.resumeToken),
    deadline: formatDeadline_(settingDate_(settings.APPLICATIONS_CLOSE)),
  }, { actor: actor, applicantId: application.applicantId });
}

/** Emails a short summary and the private link. The full answers stay on the page. */
function sendConfirmation_(application, actor) {
  const nameOf = function (personId) {
    const person = findRow_('People', 'personId', personId);
    return person ? personChoice_(person).label : '';
  };
  return sendEmail_('SUBMITTED', application.email, {
    name: application.fullName,
    applicantId: application.applicantId,
    summary: [
      'Submitted: ' + formatDeadline_(new Date(application.submittedAt)),
      'Planned school: ' + application.collegePlan,
      'Head coach: ' + nameOf(application.coachId),
      'Counselor: ' + nameOf(application.counselorId),
      '',
      'Use your private link to see or print all of your answers:',
      applicationLink_(application.resumeToken),
    ].join('\n'),
  }, { actor: actor, applicantId: application.applicantId });
}

/** Emails a counselor or coach their private link. templateKey is a request or a reminder. */
function sendReferenceEmail_(templateKey, reference, application, settings, actor) {
  return sendEmail_(templateKey, reference.personEmail, {
    personName: reference.personName,
    name: application.fullName,
    link: requiredProperty_('PUBLIC_URL') + '?p=ref&t=' + reference.token,
    deadline: formatDeadline_(settingDate_(settings.REFERENCES_CLOSE)),
  }, { actor: actor, applicantId: application.applicantId });
}

/** Tells every active admin that an application is on hold. It carries only the applicant ID, not the reason. */
function sendHoldAlerts_(applicantId, actor) {
  const words = { applicantId: applicantId };
  const staffUrl = PropertiesService.getScriptProperties().getProperty('STAFF_URL');
  // Without STAFF_URL the email fails and History says why. The counselor's answers are already saved.
  if (staffUrl) words.staffLink = staffUrl.trim() + '?p=record&id=' + encodeURIComponent(applicantId);
  readRows_('People').filter(function (person) { return person.role === 'ADMIN' && isActive_(person.active); })
    .map(function (person) { return String(person.email).trim().toLowerCase(); })
    .filter(function (email, i, all) { return all.indexOf(email) === i; })
    .forEach(function (email) { sendEmail_('HOLD_ALERT', email, words, { actor: actor, applicantId: applicantId }); });
}

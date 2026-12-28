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

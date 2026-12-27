/** What the Start and Application pages may call. Every reply is {ok: true, ...} or {ok: false, message, ...}. */

const APPLICANT = 'applicant';
const RESUME_WAIT_MINUTES = 10;

/**
 * Finds or creates the application for an email, then sends its private link.
 * The reply is the same whether or not the address is known.
 */
function startOrResume(email, noFullScholarship) {
  return reply_(function () {
    const settings = readySettings_();
    const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const open = applicationsOpen_(settings, new Date());
    if (!isEmail_(address)) stop_('Enter a complete email address.');
    if (open && noFullScholarship !== true) {
      stop_('Check the box to confirm you are not receiving a full scholarship.');
    }
    const publicUrl = requiredProperty_('PUBLIC_URL');

    // One lock covers the whole step, so two quick presses make one application and one email.
    withLock_(function () {
      let application = findRow_('Applications', 'email', address);
      if (!application && !open) return;
      if (!mayEmailLink_(address, settings, new Date())) return;
      if (!application) {
        application = newApplication_(address, settings);
        createDraft_(application, APPLICANT);
      }
      sendEmail_('RESUME_LINK', address, {
        applicantId: application.applicantId,
        link: applicationLink_(publicUrl, application.resumeToken),
        deadline: formatDeadline_(settingDate_(settings.APPLICATIONS_CLOSE)),
      }, { actor: APPLICANT, applicantId: application.applicantId });
    });
    return { ok: true };
  });
}

/** Returns one student's own application. */
function loadApplication(token) {
  return reply_(function () {
    const application = requireApplication_(token);
    return { ok: true, view: applicationView_(application, readySettings_()) };
  });
}

/** Saves the listed fields of a draft and returns the new rev. */
function saveDraft(token, rev, fields) {
  return reply_(function () {
    return withLock_(function () {
      const application = requireApplication_(token);
      const settings = readySettings_();
      if (application.status !== 'DRAFT') stop_('This application was already submitted.', { reload: true });
      requireOpen_(settings);
      requireSameRev_(application, rev);
      requireKnownFields_(fields);

      const checked = checkDraft_(fields, formChoices_(settings));
      if (checked.problems.length) {
        stop_('Not saved yet. Please fix this first.', { problems: checked.problems });
      }
      const newRev = Number(application.rev) + 1;
      updateRow_('Applications', application.applicantId,
        Object.assign(checked.cells, { rev: newRev, updatedAt: new Date() }));
      return { ok: true, rev: newRev };
    });
  });
}

/** Checks everything, signs and submits, then sends one confirmation. Submitting again changes nothing. */
function submitApplication(token, rev, signoff) {
  return reply_(function () {
    const result = withLock_(function () {
      const application = requireApplication_(token);
      const settings = readySettings_();
      if (application.status !== 'DRAFT') {
        return { view: applicationView_(application, settings), isNew: false };
      }
      requireOpen_(settings);
      requireSameRev_(application, rev);

      const problems = submissionProblems_(application, formChoices_(settings))
        .concat(signoffProblems_(signoff, settings));
      if (problems.length) stop_('Not submitted yet. Please fix these first.', { problems: problems });

      const now = new Date();
      moveForward_(application.applicantId, 'SUBMITTED', {
        noAiAt: now, accuracyAt: now, termsAt: now, signedAt: now, submittedAt: now, updatedAt: now,
        termsVersion: String(settings.TERMS_VERSION),
        signatureName: signoff.signatureName.trim(),
        rev: Number(application.rev) + 1,
      }, APPLICANT);
      const submitted = findRow_('Applications', 'applicantId', application.applicantId);
      return { view: applicationView_(submitted, settings), isNew: true, submitted: submitted };
    });

    // Only the request that changed the status gets here with isNew, so there is one email.
    if (result.isNew) sendConfirmation_(result.submitted, result.view);
    return { ok: true, view: result.view };
  });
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

/** Refuses a request with a message the student can act on. */
function stop_(message, extra) {
  const err = new Error(message);
  err.reply = Object.assign({ ok: false, message: message }, extra);
  throw err;
}

/** Returns the application for a private link key, or null. Blank and malformed keys never match. */
function findByToken_(token) {
  if (typeof token !== 'string' || !/^[0-9a-f-]{72}$/.test(token)) return null;
  return findRow_('Applications', 'resumeToken', token);
}

function requireApplication_(token) {
  const application = findByToken_(token);
  if (!application) stop_('This link does not work. Please check the link in your email, or contact us.');
  return application;
}

function readySettings_() {
  const settings = readSettings_();
  if (settingProblems_(settings).length) stop_('Applications are not open.');
  return settings;
}

function requireOpen_(settings) {
  if (!applicationsOpen_(settings, new Date())) stop_('Applications are closed, so nothing was saved.');
}

function requireSameRev_(application, rev) {
  if (typeof rev !== 'number' || rev !== Number(application.rev)) {
    stop_('Not saved. This application was changed in another tab or device since you opened it here. ' +
      'Reload to get the latest version.', { reload: true });
  }
}

function requireKnownFields_(fields) {
  const names = FORM_FIELDS.map(function (field) { return field.name; });
  const known = fields && typeof fields === 'object' && Object.keys(fields).every(function (name) {
    return names.indexOf(name) >= 0;
  });
  if (!known) stop_('Not saved. The page sent something that is not on the form.');
}

/** One link email per address every 10 minutes, and no more than the daily limit in Settings. */
function mayEmailLink_(address, settings, now) {
  const day = function (date) { return Utilities.formatDate(date, TIME_ZONE, 'yyyy-MM-dd'); };
  const sent = readRows_('History').filter(function (row) {
    return row.action === 'EMAIL_SENT' && row.field === 'RESUME_LINK';
  });
  const tooSoon = sent.some(function (row) {
    return String(row.newValue).toLowerCase() === address &&
      now.getTime() - new Date(row.at).getTime() < RESUME_WAIT_MINUTES * 60 * 1000;
  });
  if (tooSoon) return false;
  const today = sent.filter(function (row) { return day(new Date(row.at)) === day(now); }).length;
  if (today >= Number(settings.MAX_START_EMAILS_PER_DAY)) {
    console.warn('MAX_START_EMAILS_PER_DAY was reached, so a link email was not sent.');
    return false;
  }
  return true;
}

function newApplication_(address, settings) {
  const now = new Date();
  const cycle = String(settings.CYCLE).trim();
  return {
    applicantId: nextApplicantId_(cycle),
    cycle: cycle,
    rev: 1,
    createdAt: now,
    updatedAt: now,
    resumeToken: Utilities.getUuid() + Utilities.getUuid(),
    email: address,
  };
}

/** The next number for this cycle. It also looks in History, so an ID is never reused if a row is removed. */
function nextApplicantId_(cycle) {
  const prefix = 'TABC-' + cycle + '-';
  const highest = readRows_('Applications').concat(readRows_('History')).reduce(function (max, row) {
    const id = String(row.applicantId);
    const digits = id.slice(prefix.length);
    return id.indexOf(prefix) === 0 && /^\d{4}$/.test(digits) ? Math.max(max, Number(digits)) : max;
  }, 0);
  if (highest >= 9999) throw new Error('There are no applicant IDs left for ' + cycle + '.');
  return prefix + String(highest + 1).padStart(4, '0');
}

function applicationLink_(publicUrl, token) {
  return publicUrl + '?p=apply&t=' + token;
}

/** Everything the page needs. It leaves out the private link key and any status after "submitted". */
function applicationView_(application, settings) {
  const submitted = application.status !== 'DRAFT';
  const choices = formChoices_(settings);
  if (submitted) keepChosenPeople_(choices, application);
  const fields = {};
  FORM_FIELDS.forEach(function (field) {
    fields[field.name] = formValue_(field, application[field.name]);
  });
  const view = {
    submitted: submitted,
    open: applicationsOpen_(settings, new Date()),
    applicantId: String(application.applicantId),
    email: String(application.email),
    rev: Number(application.rev),
    fields: fields,
    form: FORM_FIELDS,
    choices: choices,
    grades: GRADES,
    roles: PARTICIPATION_ROLES,
    essayMaxWords: ESSAY_MAX_WORDS,
    deadline: formatDeadline_(settingDate_(settings.APPLICATIONS_CLOSE)),
    contactEmail: String(settings.CONTACT_EMAIL),
  };
  if (submitted) {
    view.submittedAt = formatDeadline_(new Date(application.submittedAt));
    view.signatureName = String(application.signatureName);
  } else {
    view.wording = {
      statement: String(settings.STATEMENT_TEXT),
      accuracy: String(settings.ACCURACY_TEXT),
      terms: String(settings.TERMS_TEXT),
      termsVersion: String(settings.TERMS_VERSION),
    };
  }
  return view;
}

/** Keeps a chosen coach or counselor readable on the confirmation after they leave the active list. */
function keepChosenPeople_(choices, application) {
  [['coach', application.coachId], ['counselor', application.counselorId]].forEach(function (pair) {
    const listed = choices[pair[0]].some(function (choice) { return choice.id === pair[1]; });
    const person = listed ? null : findRow_('People', 'personId', pair[1]);
    if (person) choices[pair[0]].push(personChoice_(person));
  });
}

/** Emails a short summary and the private link. The full answers stay on the page. */
function sendConfirmation_(application, view) {
  const nameOf = function (list, id) {
    const match = list.filter(function (choice) { return choice.id === id; })[0];
    return match ? match.label : '';
  };
  sendEmail_('SUBMITTED', application.email, {
    name: application.fullName,
    applicantId: application.applicantId,
    summary: [
      'Submitted: ' + view.submittedAt,
      'Planned school: ' + application.collegePlan,
      'Head coach: ' + nameOf(view.choices.coach, application.coachId),
      'Counselor: ' + nameOf(view.choices.counselor, application.counselorId),
      '',
      'Use your private link to see or print all of your answers:',
      applicationLink_(requiredProperty_('PUBLIC_URL'), application.resumeToken),
    ].join('\n'),
  }, { actor: APPLICANT, applicantId: application.applicantId });
}

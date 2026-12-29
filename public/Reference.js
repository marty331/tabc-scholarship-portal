/** What the counselor and coach form may call. Every reply is {ok: true, ...} or {ok: false, message, ...}. */

/** Returns the form, or the submitted answers, with the student's main identifiers only. */
function loadReference(token) {
  return reply_(function () {
    const reference = requireReference_(token);
    return { ok: true, view: referenceView_(reference, readySettings_()) };
  });
}

/** Saves a finished form, places a hold if a counselor answered No, and moves the application on if it is ready. */
function submitReference(token, answers) {
  return reply_(function () {
    const result = withLock_(function () {
      const reference = requireReference_(token);
      const settings = readySettings_();
      const application = findRow_('Applications', 'applicantId', reference.applicantId);
      const actor = REFERENCE_ROLES[reference.role].label.toLowerCase();
      if (reference.status === 'SUBMITTED') {
        stop_('This form was already submitted, so nothing was changed.', { reload: true });
      }
      if (reference.status !== 'SENT' || !application || application.status !== 'IN_REFERENCES') {
        stop_('This form is not accepting answers right now, so nothing was saved.', { reload: true });
      }
      if (!referencesOpen_(settings, new Date())) stop_('The deadline has passed, so nothing was saved.');

      const checked = checkReference_(reference.role, answers, settings);
      if (checked.problems.length) stop_('Not submitted yet. Please fix these first.', { problems: checked.problems });

      // The hold is saved first, so a half-finished write can never let the application move on.
      const onHold = placeHold_(application, reference, checked.cells, actor);
      const now = new Date();
      changeReferenceStatus_(reference, 'SUBMITTED',
        Object.assign(checked.cells, { attestedAt: now, submittedAt: now }), actor);
      applyReferenceRule_(application.applicantId, actor);
      return { onHold: onHold, applicantId: application.applicantId, actor: actor,
        view: referenceView_(findRow_('References', 'referenceId', reference.referenceId), settings) };
    });
    if (result.onHold) sendHoldAlerts_(result.applicantId, result.actor);
    return { ok: true, view: result.view };
  });
}

/** Status rule 3: a counselor's No fills holdReason. Returns true if it did. */
function placeHold_(application, reference, cells, actor) {
  if (reference.role !== 'COUNSELOR') return false;
  const noes = [['academicEligible', 'Academic eligibility'], ['behaviorEligible', 'Behavior eligibility']]
    .filter(function (pair) { return cells[pair[0]] === 'No'; }).map(function (pair) { return pair[1]; });
  if (!noes.length) return false;
  const holdReason = 'Counselor answered No: ' + noes.join(', ');
  updateRow_('Applications', application.applicantId, Object.assign(saveStamp_(application), { holdReason: holdReason }));
  addHistory_({ actor: actor, applicantId: application.applicantId, action: 'HOLD_PLACED', newValue: holdReason });
  return true;
}

/** Finds a request by its private link key, or null. A replaced request never matches. */
function findReferenceByToken_(token) {
  if (typeof token !== 'string' || !/^[0-9a-f-]{72}$/.test(token)) return null;
  const reference = findRow_('References', 'token', token);
  return reference && reference.status !== 'REPLACED' ? reference : null;
}

/** Like findReferenceByToken_, but an unanswered link also stops working after REFERENCES_CLOSE. */
function findReference_(token, settings) {
  const reference = findReferenceByToken_(token);
  const expired = reference && reference.status !== 'SUBMITTED' && !referencesOpen_(settings, new Date());
  return expired ? null : reference;
}

function requireReference_(token) {
  const reference = findReferenceByToken_(token);
  if (!reference) stop_('This link does not work. Please check the link in your email, or contact us.');
  return reference;
}

/** Everything the page needs. Each value is listed by name, so nothing from the application can slip in. */
function referenceView_(reference, settings) {
  const application = findRow_('Applications', 'applicantId', reference.applicantId);
  if (!application) throw new Error('No application has the ID ' + reference.applicantId + '.');
  const submitted = reference.status === 'SUBMITTED';
  const questions = referenceQuestions_(reference.role, settings);
  const view = {
    title: REFERENCE_ROLES[reference.role].label + ' form',
    personName: String(reference.personName),
    submitted: submitted,
    open: reference.status === 'SENT' && application.status === 'IN_REFERENCES' && referencesOpen_(settings, new Date()),
    student: [
      { label: 'Student', text: String(application.fullName) },
      { label: 'Applicant ID', text: String(application.applicantId) },
      { label: 'Graduation year', text: String(settings.CYCLE) },
      { label: 'Sport', text: sportsText_(application) },
    ],
    deadline: formatDeadline_(settingDate_(settings.REFERENCES_CLOSE)),
    contactEmail: String(settings.CONTACT_EMAIL),
    questions: questions,
  };
  if (submitted) {
    const saved = reference.role === 'COACH' ? parsed_(reference.coachAnswers, {}) : reference;
    view.submittedAt = formatDeadline_(new Date(reference.submittedAt));
    view.answers = questions.map(function (question) {
      const value = saved[question.key];
      return { label: question.label, text: String(value === undefined ? '' : value) };
    }).concat({ label: 'Comment', text: String(reference.comment) });
  }
  return view;
}

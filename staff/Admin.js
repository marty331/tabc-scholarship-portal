/** What the admin pages may call. Every reply is {ok: true, ...} or {ok: false, message, ...}. */

const PROGRAM_SCOPE = 'PROGRAM';
const NOTE_MAX = 5000;
const REASON_MAX = 1000;
const EMAIL_FAILED_TEXT = 'The email failed. The newest History row says why. Reload this page to see it.';

/** The order an application moves through, before any award or result. */
const STATUS_ORDER = ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW', 'IN_COMMITTEE'];

/** Awards and results, each with the status it normally follows. An admin can undo them. */
const UNDO_STATUSES = { AWARDED_MEMORIAL: 'READY_FOR_REVIEW', AWARDED_OTHS: 'IN_COMMITTEE', NOT_SELECTED: 'IN_COMMITTEE' };

/** Pages 1 to 3 may be corrected. Page 4 is the student's own writing, and page 5 is the signature. */
const LAST_EDITABLE_PAGE = 3;
const EMAIL_FIELD = { name: 'email', page: 1, type: 'email', required: true, label: 'Email' };

const ACTION_LABELS = {
  STATUS_CHANGED: 'Status changed', EDITED: 'Edited', SIGNATURE_CLEARED: 'Signature cleared',
  NOTE_ADDED: 'Note added', NOTE_EDITED: 'Note edited', NOTE_DELETED: 'Note deleted',
  REFERENCE_REQUESTED: 'Reference requested', REFERENCE_SUBMITTED: 'Reference submitted',
  REFERENCE_REPLACED: 'Reference replaced', REFERENCE_WAIVED: 'Reference waived',
  AWARD_GIVEN: 'Award given', AWARD_REMOVED: 'Award removed', MASK_WORDS_CHANGED: 'Words to hide changed',
  HOLD_PLACED: 'Hold placed', HOLD_CLEARED: 'Hold cleared',
  EMAIL_SENT: 'Email sent', EMAIL_FAILED: 'Email failed',
};

// ---- Functions a page may call ----

/** Returns the counts and the matching applicants. filter: {status, search}, both optional. */
function getDashboard(filter) {
  requireAdmin_();
  return reply_(function () {
    const wanted = filter || {};
    const search = String(wanted.search || '').trim().toLowerCase();
    const applications = readRows_('Applications');
    const people = peopleLabels_();

    const counts = Object.keys(STATUSES).map(function (key) {
      return { key: key, label: STATUSES[key].label,
        count: applications.filter(function (application) { return application.status === key; }).length };
    });
    const matches = applications.filter(function (application) {
      return (!wanted.status || application.status === wanted.status) &&
        [application.fullName, application.applicantId].some(function (text) {
          return String(text).toLowerCase().indexOf(search) >= 0;
        });
    }).sort(function (a, b) { return isoText_(b.updatedAt).localeCompare(isoText_(a.updatedAt)); });

    // Only what the list shows. Never copy a whole row here: rows hold essays and private link keys.
    const applicants = matches.map(function (application) {
      return {
        applicantId: String(application.applicantId),
        name: String(application.fullName),
        sport: sportsText_(application),
        counselor: personText_(people, application.counselorId),
        coach: personText_(people, application.coachId),
        statusLabel: statusLabel_(application.status),
        onHold: Boolean(application.holdReason),
        updated: when_(application.updatedAt),
      };
    });
    return { ok: true, total: applications.length, counts: counts, applicants: applicants };
  });
}

/** Returns one full record, without private link keys. */
function getApplication(applicantId) {
  requireAdmin_();
  return reply_(function () {
    return { ok: true, record: recordView_(requireApplicant_(applicantId)) };
  });
}

/** Marks an application Not eligible, with a required reason. */
function markNotEligible(applicantId, reason) {
  const admin = requireAdmin_();
  return reply_(function () {
    const why = requireReason_(reason);
    withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (!canMarkNotEligible_(application)) {
        stop_('An application that is ' + statusLabel_(application.status) + ' cannot be marked Not eligible.');
      }
      moveForward_(applicantId, 'NOT_ELIGIBLE',
        Object.assign(saveStamp_(application), { notEligibleReason: why }), admin, why);
    });
    return recordReply_(applicantId, 'Marked Not eligible.');
  });
}

/** Corrects student details. changes: {column: new value}. Each corrected answer gets its own History row. */
function editApplication(applicantId, changes, reason) {
  const admin = requireAdmin_();
  return reply_(function () {
    const why = requireReason_(reason);
    const edited = withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (application.status === 'DRAFT') stop_('This is still a draft, so only the student can change it.');
      const cells = checkEdit_(application, changes);
      const saved = updateRow_('Applications', applicantId, cells);
      if (saved.length) updateRow_('Applications', applicantId, saveStamp_(application));
      saved.forEach(function (change) {
        addHistory_({ actor: admin, applicantId: applicantId, action: 'EDITED', field: change.field,
          oldValue: change.oldValue, newValue: change.newValue, reason: why });
      });
      return saved.length;
    });
    return recordReply_(applicantId, edited ? 'Saved.' : 'Nothing was different, so nothing was saved.');
  });
}

/** Moves an application back, forward past a step, or out of an award or result, with a required reason. */
function moveStatus(applicantId, toStatus, reason) {
  const admin = requireAdmin_();
  return reply_(function () {
    const why = requireReason_(reason);
    const reopening = toStatus === 'DRAFT';
    if (reopening) requiredProperty_('PUBLIC_URL'); // Stops here if the student's link cannot be built.

    withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (allowedMoves_(application).indexOf(toStatus) < 0) {
        stop_('This application cannot move from ' + statusLabel_(application.status) + ' to ' +
          statusLabel_(toStatus) + ' here.' + moveNote_(application));
      }
      const changes = saveStamp_(application);
      if (application.status === 'NOT_ELIGIBLE') changes.notEligibleReason = '';
      if (UNDO_STATUSES[application.status]) {
        changes.award = '';
        changes.awardedAt = '';
        if (application.award) {
          addHistory_({ actor: admin, applicantId: applicantId, action: 'AWARD_REMOVED', oldValue: application.award, reason: why });
        }
      }
      if (reopening) {
        ['noAiAt', 'accuracyAt', 'termsAt', 'termsVersion', 'signatureName', 'signedAt', 'submittedAt']
          .forEach(function (column) { changes[column] = ''; });
        addHistory_({ actor: admin, applicantId: applicantId, action: 'SIGNATURE_CLEARED', field: 'signatureName',
          oldValue: application.signatureName, reason: why });
      }
      changeStatus_(application, toStatus, changes, admin, why);
    });

    if (!reopening) return recordReply_(applicantId, 'Moved to ' + statusLabel_(toStatus) + '.');
    const application = requireApplicant_(applicantId);
    const sent = sendEmail_('REOPENED', application.email, {
      name: application.fullName, link: applicationLink_(application.resumeToken), reason: why,
    }, { actor: admin, applicantId: applicantId });
    return recordReply_(applicantId, 'Moved to Draft. ' +
      (sent ? 'The student was emailed a link.' : 'The email to the student failed. Use Resend below.') +
      (applicationsOpen_(readSettings_(), new Date()) ? ''
        : ' Applications are closed right now, so the student cannot save or submit until the dates in Settings change.'));
  });
}

/** Confirms eligibility, moves to In KISD References, and emails each reference that is still missing. */
function verifyEligibility(applicantId) {
  const admin = requireAdmin_();
  return reply_(function () {
    requiredProperty_('PUBLIC_URL');
    const settings = readSettings_();
    const result = withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (application.status !== 'SUBMITTED') stop_('Only an application that is Submitted can be verified.');
      if (application.fullScholarship === 'Yes') {
        stop_('The full scholarship answer is Yes, so this student cannot be verified.');
      }
      const missing = Object.keys(REFERENCE_ROLES).map(function (role) {
        return { role: role, current: currentReference_(applicantId, role) };
      }).filter(function (item) { return !referenceDone_(item.current); });
      // Check everything before changing anything.
      if (missing.length) requireReferencesOpen_(settings);
      missing.forEach(function (item) {
        item.person = requirePerson_(item.role, application[REFERENCE_ROLES[item.role].column]);
      });

      moveForward_(applicantId, 'IN_REFERENCES', saveStamp_(application), admin);
      const toEmail = missing.map(function (item) {
        const samePerson = item.current && item.current.personId === item.person.personId &&
          item.current.personEmail === String(item.person.email).trim();
        if (samePerson) {
          // The paused link works again. The person gets it a second time.
          updateRow_('References', item.current.referenceId, { sentAt: new Date() });
          return item.current;
        }
        if (item.current) {
          changeReferenceStatus_(item.current, 'REPLACED', {}, admin, 'The person or their email changed before verifying again');
        }
        return addReference_(applicantId, item.role, item.person, admin);
      });
      return { application: application, toEmail: toEmail, moved: applyReferenceRule_(applicantId, admin) };
    });
    const failed = result.toEmail.filter(function (reference) {
      return !sendReferenceEmail_(REFERENCE_ROLES[reference.role].template, reference, result.application, settings, admin);
    });
    return recordReply_(applicantId, 'Eligibility verified. ' + (failed.length
      ? 'An email failed. Use Resend under References.'
      : 'Emails sent: ' + result.toEmail.length + '.') + movedText_(result.moved));
  });
}

/** Replaces a reference request and emails the new person. The old link stops working. */
function changeReference(applicantId, role, personId, reason) {
  const admin = requireAdmin_();
  return reply_(function () {
    const why = requireReason_(reason);
    requireRole_(role);
    requiredProperty_('PUBLIC_URL');
    const settings = readSettings_();
    const result = withLock_(function () {
      const application = requireInReferences_(applicantId);
      requireReferencesOpen_(settings);
      const person = requirePerson_(role, personId);
      const old = currentReference_(applicantId, role);
      if (old) changeReferenceStatus_(old, 'REPLACED', {}, admin, why);
      const changes = saveStamp_(application);
      changes[REFERENCE_ROLES[role].column] = person.personId;
      updateRow_('Applications', applicantId, changes);
      return { application: application, reference: addReference_(applicantId, role, person, admin) };
    });
    const sent = sendReferenceEmail_(REFERENCE_ROLES[role].template, result.reference, result.application, settings, admin);
    return recordReply_(applicantId, sent ? 'A new link was emailed to ' + result.reference.personName + '. The old link no longer works.'
      : 'The request was changed, but the email failed. Use Resend under References.');
  });
}

/** Marks a missing reference as not needed, with a required reason, then moves on if both are done. */
function waiveReference(applicantId, role, reason) {
  const admin = requireAdmin_();
  return reply_(function () {
    const why = requireReason_(reason);
    requireRole_(role);
    const moved = withLock_(function () {
      const application = requireInReferences_(applicantId);
      const current = currentReference_(applicantId, role);
      if (referenceDone_(current)) stop_('That reference is not missing, so there is nothing to waive.');
      const personId = application[REFERENCE_ROLES[role].column];
      changeReferenceStatus_(current || addReference_(applicantId, role,
        findRow_('People', 'personId', personId) || { personId: personId, name: '', email: '' }, admin),
      'WAIVED', {}, admin, why);
      return applyReferenceRule_(applicantId, admin);
    });
    return recordReply_(applicantId, REFERENCE_ROLES[role].label + ' form waived.' + movedText_(moved));
  });
}

/** Clears a hold with a required reason, then moves on if both references are done. */
function clearHold(applicantId, reason) {
  const admin = requireAdmin_();
  return reply_(function () {
    const why = requireReason_(reason);
    const moved = withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (application.status === 'DRAFT') stop_('This is still a draft, so only the student can change it.');
      if (!application.holdReason) stop_('This application is not on hold.');
      updateRow_('Applications', applicantId, Object.assign(saveStamp_(application), { holdReason: '' }));
      addHistory_({ actor: admin, applicantId: applicantId, action: 'HOLD_CLEARED',
        oldValue: application.holdReason, reason: why });
      return applyReferenceRule_(applicantId, admin);
    });
    return recordReply_(applicantId, 'Hold cleared.' + movedText_(moved));
  });
}

/** Resends an email: RESUME_LINK for a draft, SUBMITTED for the confirmation, or a reference request. */
function resendEmail(applicantId, kind) {
  const admin = requireAdmin_();
  return reply_(function () {
    const application = requireApplicant_(applicantId);
    const settings = readSettings_();
    const role = Object.keys(REFERENCE_ROLES).filter(function (key) { return REFERENCE_ROLES[key].template === kind; })[0];
    if (role) {
      requireInReferences_(applicantId);
      requireReferencesOpen_(settings);
      const reference = currentReference_(applicantId, role);
      if (!reference || reference.status !== 'SENT') stop_('That reference is not waiting for an answer.');
      if (!sendReferenceEmail_(kind, reference, application, settings, admin)) stop_(EMAIL_FAILED_TEXT);
      return recordReply_(applicantId, 'Email sent to ' + reference.personName + '.');
    }
    if (kind !== resendKind_(application)) stop_('That email does not fit this application’s status.');
    if (!settingDate_(settings.APPLICATIONS_CLOSE)) stop_('Fix APPLICATIONS_CLOSE in the Settings tab first.');
    const sent = kind === 'RESUME_LINK' ? sendResumeLink_(application, settings, admin)
      : sendConfirmation_(application, admin);
    if (!sent) stop_(EMAIL_FAILED_TEXT);
    return recordReply_(applicantId, 'Email sent.');
  });
}

/** Returns the notes for the whole cycle. */
function getProgramNotes() {
  requireAdmin_();
  return reply_(function () { return notesReply_(PROGRAM_SCOPE); });
}

/** Adds a note. scope is an applicant ID or PROGRAM. */
function addNote(scope, text) {
  const admin = requireAdmin_();
  return reply_(function () {
    const typed = requireNoteText_(text);
    if (scope !== PROGRAM_SCOPE) requireApplicant_(scope);
    const noteId = Utilities.getUuid();
    withLock_(function () {
      addRow_('Notes', { noteId: noteId, scope: scope, author: admin, createdAt: new Date(), text: typed });
      addNoteHistory_(admin, 'NOTE_ADDED', { noteId: noteId, scope: scope }, '', typed);
    });
    return notesReply_(scope);
  });
}

/** Changes a note. The old text goes to History. */
function editNote(noteId, text) {
  const admin = requireAdmin_();
  return reply_(function () {
    const typed = requireNoteText_(text);
    const note = withLock_(function () {
      const current = requireNote_(noteId);
      if (current.text !== typed) {
        updateRow_('Notes', noteId, { text: typed, editedAt: new Date() });
        addNoteHistory_(admin, 'NOTE_EDITED', current, current.text, typed);
      }
      return current;
    });
    return notesReply_(note.scope);
  });
}

/** Hides a note. The old text goes to History. */
function deleteNote(noteId) {
  const admin = requireAdmin_();
  return reply_(function () {
    const note = withLock_(function () {
      const current = requireNote_(noteId);
      updateRow_('Notes', noteId, { deletedAt: new Date() });
      addNoteHistory_(admin, 'NOTE_DELETED', current, current.text, '');
      return current;
    });
    return notesReply_(note.scope);
  });
}

// ---- Rules ----

/** Email plus every form answer. A function, because Google may run this file before Validate.js. */
function recordFields_() {
  return [EMAIL_FIELD].concat(FORM_FIELDS);
}

function requireApplicant_(applicantId) {
  const application = typeof applicantId === 'string' ? findRow_('Applications', 'applicantId', applicantId) : null;
  if (!application) stop_('No application has that ID.');
  return application;
}

function requireRole_(role) {
  if (typeof role !== 'string' || !Object.prototype.hasOwnProperty.call(REFERENCE_ROLES, role)) {
    stop_('Choose the counselor or the head coach.');
  }
}

function requireInReferences_(applicantId) {
  const application = requireApplicant_(applicantId);
  if (application.status !== 'IN_REFERENCES') {
    stop_('References can be changed only while the application is ' + statusLabel_('IN_REFERENCES') + '.');
  }
  return application;
}

function requireReferencesOpen_(settings) {
  if (!referencesOpen_(settings, new Date())) {
    stop_('Reference links are closed, so no request was sent. Change REFERENCES_CLOSE in the Settings tab first.');
  }
}

/** Finds an active person in this role with a usable email, or refuses. */
function requirePerson_(role, personId) {
  const person = typeof personId === 'string' ? findRow_('People', 'personId', personId) : null;
  if (!person || person.role !== role || !isActive_(person.active) || !isEmail_(String(person.email).trim())) {
    stop_('Pick an active ' + REFERENCE_ROLES[role].label.toLowerCase() + ' with a complete email in the People tab. ' +
      'Nothing was changed.');
  }
  return person;
}

function movedText_(moved) {
  return moved ? ' The application moved to ' + statusLabel_('READY_FOR_REVIEW') + '.' : '';
}

function requireReason_(reason) {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (!text) stop_('Give a reason first. Nothing was changed.');
  if (text.length > REASON_MAX) stop_('Use ' + REASON_MAX + ' characters or fewer for the reason.');
  return text;
}

function requireNoteText_(text) {
  if (typeof text !== 'string' || !text.trim()) stop_('Type a note first.');
  if (text.length > NOTE_MAX) stop_('Use ' + NOTE_MAX + ' characters or fewer for a note.');
  return text;
}

function requireNote_(noteId) {
  const note = typeof noteId === 'string' ? findRow_('Notes', 'noteId', noteId) : null;
  if (!note || note.deletedAt) stop_('That note is gone. Reload the page to see the latest notes.');
  return note;
}

function canMarkNotEligible_(application) {
  const status = STATUSES[application.status];
  return Boolean(status) && status.next.indexOf('NOT_ELIGIBLE') >= 0;
}

/** Where an admin may move this application with moveStatus. See docs/DECISIONS.md, "Milestone 3". */
function allowedMoves_(application) {
  const from = application.status;
  let position = STATUS_ORDER.indexOf(from);
  let moves;
  // Status rule 7: undoing goes back to the status before. This works even with a full scholarship.
  if (UNDO_STATUSES[from]) return [statusBefore_(application, UNDO_STATUSES[from])];
  if (from === 'NOT_ELIGIBLE') {
    // Back to where it was, or earlier.
    position = Math.max(STATUS_ORDER.indexOf(statusBefore_(application, 'SUBMITTED')), 1);
    moves = STATUS_ORDER.slice(0, position + 1);
  } else if (position < 1) {
    return []; // A draft belongs to the student.
  } else {
    moves = STATUS_ORDER.filter(function (status) { return status !== from; });
  }
  // Entering references means emailing the counselor and coach, which verifyEligibility does.
  if (from === 'SUBMITTED') moves = moves.filter(function (status) { return status !== 'IN_REFERENCES'; });
  if (application.holdReason) {
    moves = moves.filter(function (status) { return STATUS_ORDER.indexOf(status) <= 2; });
  }
  if (application.fullScholarship === 'Yes') {
    moves = moves.filter(function (status) { return STATUS_ORDER.indexOf(status) <= 1; });
  }
  return moves;
}

/** Says why some moves are missing, or returns ''. */
function moveNote_(application) {
  if (application.status === 'DRAFT') return ' Only the student can submit a draft.';
  if (application.fullScholarship === 'Yes') {
    return ' The full scholarship answer is Yes, so it can only go to Draft, Submitted or Not eligible.';
  }
  if (application.holdReason) return ' It is on hold, so it cannot move past In KISD References.';
  return '';
}

/** The status an application had before its current one, from History, or the fallback if History does not say. */
function statusBefore_(application, fallback) {
  const moves = readRows_('History').filter(function (row) {
    return row.applicantId === application.applicantId && row.action === 'STATUS_CHANGED' && row.newValue === application.status;
  });
  const before = moves.length ? moves[moves.length - 1].oldValue : '';
  return STATUS_ORDER.indexOf(before) > 0 ? before : fallback;
}

/** The answers an admin may correct now. A new coach or counselor needs a new link once references start. */
function editableFields_(application) {
  if (application.status === 'DRAFT') return [];
  return recordFields_().filter(function (field) {
    const isPerson = field.type === 'coach' || field.type === 'counselor';
    return field.page <= LAST_EDITABLE_PAGE && (!isPerson || application.status === 'SUBMITTED');
  });
}

/** Checks corrections and returns the cells to save. Refuses with every problem at once. */
function checkEdit_(application, changes) {
  const editable = editableFields_(application);
  const names = changes && typeof changes === 'object' ? Object.keys(changes) : [];
  const known = names.every(function (name) {
    return editable.some(function (field) { return field.name === name; });
  });
  if (!names.length) stop_('Change something first.');
  if (!known) stop_('Not saved. One of those answers cannot be changed here.');

  const settings = readSettings_();
  if (settingProblems_(settings).indexOf('LONG_TEXT_MAX') >= 0) stop_('Fix LONG_TEXT_MAX in the Settings tab first.');
  const choices = formChoices_(settings);
  const cells = {};
  let problems = [];
  editable.forEach(function (field) {
    if (names.indexOf(field.name) < 0) return;
    const message = answerProblem_(field, changes[field.name], choices);
    if (message) problems.push(problem_(field, message));
    else cells[field.name] = checkField_(field, changes[field.name], choices).cell;
  });
  if ('parent2Name' in cells || 'parent2Email' in cells) {
    problems = problems.concat(parentTwoProblems_(Object.assign({}, application, cells)));
  }
  const sameEmail = cells.email && findRow_('Applications', 'email', cells.email);
  if (sameEmail && sameEmail.applicantId !== application.applicantId) {
    problems.push(problem_(EMAIL_FIELD, sameEmail.applicantId + ' already uses this address.'));
  }
  if (problems.length) stop_('Not saved yet. Please fix this first.', { problems: problems });
  return cells;
}

function resendKind_(application) {
  return application.status === 'DRAFT' ? 'RESUME_LINK' : 'SUBMITTED';
}

function addNoteHistory_(admin, action, note, oldText, newText) {
  addHistory_({
    actor: admin, action: action, field: 'note ' + note.noteId, oldValue: oldText, newValue: newText,
    applicantId: note.scope === PROGRAM_SCOPE ? '' : note.scope,
  });
}

// ---- What the pages receive ----

function recordReply_(applicantId, message) {
  return { ok: true, message: message, record: recordView_(requireApplicant_(applicantId)) };
}

function notesReply_(scope) {
  const reply = { ok: true, notes: notesView_(scope) };
  if (scope !== PROGRAM_SCOPE) reply.history = historyView_(scope, peopleLabels_());
  return reply;
}

/** Every answer and the sign-off, as labels and text. */
function recordAnswers_(application, people) {
  return recordFields_().map(function (field) {
    return { label: field.label, text: displayValue_(field, application[field.name], people) };
  }).concat([
    { label: 'I did not use AI: checked', text: when_(application.noAiAt) },
    { label: 'Accuracy statement: checked', text: when_(application.accuracyAt) },
    { label: 'Terms and conditions: checked', text: when_(application.termsAt) },
    { label: 'Terms version', text: String(application.termsVersion) },
    { label: 'Signature of applicant', text: String(application.signatureName) },
    { label: 'Date of application', text: when_(application.signedAt) },
  ]);
}

/** Everything the record page shows. Each value is listed here by name, so a private link key cannot slip in. */
function recordView_(application) {
  const people = peopleLabels_();
  const settings = readSettings_();
  const choices = formChoices_(settings);
  keepChosenPeople_(choices, application);
  const editable = editableFields_(application);
  const id = String(application.applicantId);
  return {
    applicantId: id,
    name: String(application.fullName),
    statusLabel: statusLabel_(application.status),
    created: when_(application.createdAt),
    updated: when_(application.updatedAt),
    submitted: when_(application.submittedAt),
    holdReason: String(application.holdReason),
    notEligibleReason: String(application.notEligibleReason),
    maskWords: String(application.maskWords),
    canSetMaskWords: application.status !== 'DRAFT',
    canUndo: Boolean(UNDO_STATUSES[application.status]),
    awardActions: awardActions_(application, settings),
    award: String(application.award),
    answers: recordAnswers_(application, people),
    edit: editable.map(function (field) {
      return { name: field.name, label: field.label, type: field.type, required: field.required,
        value: savedValue_(field, application[field.name]) };
    }),
    choices: choices,
    grades: GRADES,
    roles: PARTICIPATION_ROLES,
    canMarkNotEligible: canMarkNotEligible_(application),
    canVerify: application.status === 'SUBMITTED' && application.fullScholarship !== 'Yes',
    canClearHold: Boolean(application.holdReason) && application.status !== 'DRAFT',
    referenceActions: referenceActions_(application, choices),
    moves: allowedMoves_(application).map(function (key) { return { id: key, label: statusLabel_(key) }; }),
    moveNote: moveNote_(application).trim(),
    resendKind: resendKind_(application),
    references: referencesView_(id, settings),
    notes: notesView_(id),
    history: historyView_(id, people),
  };
}

/** What an admin may do with each reference right now. Empty unless the application is in references. */
function referenceActions_(application, choices) {
  if (application.status !== 'IN_REFERENCES') return [];
  return Object.keys(REFERENCE_ROLES).map(function (role) {
    const current = currentReference_(application.applicantId, role);
    return {
      role: role, label: REFERENCE_ROLES[role].label,
      people: choices[role === 'COACH' ? 'coach' : 'counselor'],
      canWaive: !referenceDone_(current),
      resendKind: current && current.status === 'SENT' ? REFERENCE_ROLES[role].template : '',
    };
  });
}

/** The coach's answers with their question wording, or the question key if the wording is gone. */
function coachItems_(reference, settings) {
  const labels = {};
  (coachQuestions_(settings) || []).forEach(function (question) { labels[question.key] = question.label; });
  const answers = parsed_(reference.coachAnswers, {});
  return Object.keys(answers).map(function (key) { return { label: labels[key] || key, value: answers[key] }; });
}

/** rows is optional: print passes the tab it already read. */
function referencesView_(applicantId, settings, rows) {
  return (rows || readRows_('References')).filter(function (row) { return row.applicantId === applicantId; })
    .map(function (row) {
      const answers = [
        { label: 'Academic eligibility met?', value: row.academicEligible },
        { label: 'Weighted GPA', value: row.weightedGpa },
        { label: 'Behavior eligibility met?', value: row.behaviorEligible },
      ].concat(coachItems_(row, settings), { label: 'Comment', value: row.comment })
        .filter(function (item) { return item.value !== '' && item.value !== undefined; })
        .map(function (item) { return { label: item.label, text: String(item.value) }; });
      return {
        title: (REFERENCE_ROLES[row.role] ? REFERENCE_ROLES[row.role].label : String(row.role)) + ': ' + row.personName,
        state: { SENT: 'Waiting for an answer', SUBMITTED: 'Submitted', REPLACED: 'Replaced', WAIVED: 'Waived' }[
          row.status] || String(row.status),
        sent: when_(row.sentAt),
        submitted: when_(row.submittedAt),
        answers: answers,
      };
    });
}

function notesView_(scope, rows) {
  return (rows || readRows_('Notes')).filter(function (note) { return note.scope === scope && !note.deletedAt; })
    .map(function (note) {
      return { noteId: String(note.noteId), author: String(note.author), text: String(note.text),
        created: when_(note.createdAt), edited: when_(note.editedAt) };
    }).reverse();
}

/** Newest first. Values are turned into the words an admin sees elsewhere. */
function historyView_(applicantId, people, rows) {
  return (rows || readRows_('History')).filter(function (row) { return row.applicantId === applicantId; })
    .map(function (row) {
      const field = recordFields_().filter(function (f) { return f.name === row.field; })[0];
      const show = function (value) {
        if (row.field === 'status') return value ? statusLabel_(value) : '';
        return String(hideTokens_(field ? displayValue_(field, value, people) : String(value)));
      };
      const detail = field ? (field.short || field.label) : REFERENCE_ROLES[row.field] ? REFERENCE_ROLES[row.field].label : /^(status|signatureName|note .*)$/.test(row.field) ? '' : row.field;
      return {
        at: when_(row.at),
        actor: String(row.actor),
        what: (ACTION_LABELS[row.action] || String(row.action)) + (detail ? ': ' + detail : ''),
        oldValue: show(row.oldValue),
        newValue: show(row.newValue),
        reason: String(row.reason),
      };
    }).reverse();
}

/** What the Settings check page shows. It reports problems and changes nothing. */
function settingsCheck_() {
  const problems = settingProblems_(readSettings_());
  const templates = readRows_('Templates');
  const active = readRows_('People').filter(function (person) { return isActive_(person.active); });
  const people = [['ADMIN', 'At least one active admin'], ['COUNSELOR', 'At least one active counselor'],
    ['COACH', 'At least one active coach']].map(function (pair) {
    return { name: pair[1], ok: active.some(function (person) { return person.role === pair[0]; }) };
  });
  active.forEach(function (person) {
    const missing = [];
    if (['ADMIN', 'COUNSELOR', 'COACH'].indexOf(person.role) < 0) missing.push('role');
    if (!String(person.name).trim()) missing.push('name');
    if (!isEmail_(String(person.email).trim())) missing.push('email');
    if (person.role === 'COACH' && !String(person.sport).trim()) missing.push('sport');
    if (missing.length) people.push({ name: 'People row ' + (person.personId || '(no ID)') + ': ' + missing.join(', '), ok: false });
  });
  return [
    { title: 'Settings', items: SETTING_KEYS.map(function (key) {
      return { name: key, ok: problems.indexOf(key) < 0 };
    }) },
    { title: 'People', items: people },
    { title: 'Email templates', items: TEMPLATE_KEYS.map(function (key) {
      return { name: key, ok: templates.some(function (row) {
        return row.key === key && String(row.subject).trim() && String(row.body).trim();
      }) };
    }) },
  ];
}

// ---- Turning cells into words ----

function statusLabel_(key) {
  return STATUSES[key] ? STATUSES[key].label : String(key || '(no status)');
}

/** {personId: "Name (Sport)"} for everyone in People, active or not. */
function peopleLabels_() {
  const labels = {};
  readRows_('People').forEach(function (person) { labels[person.personId] = personChoice_(person).label; });
  return labels;
}

function personText_(people, personId) {
  return people[personId] || String(personId === undefined ? '' : personId);
}

function savedValue_(field, cell) {
  return field.type === 'participation' ? parsed_(cell, []) : formValue_(field, cell);
}

function displayValue_(field, cell, people) {
  if (field.type === 'participation') {
    return parsed_(cell, []).map(function (row) { return (row.role || '?') + ', ' + (row.sport || '?'); }).join('\n');
  }
  if (field.type === 'grades') return formValue_(field, cell).join(', ');
  if (field.type === 'coach' || field.type === 'counselor') return personText_(people, cell);
  return formValue_(field, cell);
}

function isoText_(value) {
  return isDate_(value) ? value.toISOString() : String(value === undefined ? '' : value);
}

/** A saved time in Central time, or '' if blank. */
function when_(value) {
  if (!value) return '';
  const date = isDate_(value) ? value : new Date(value);
  return isNaN(date.getTime()) ? String(value) : Utilities.formatDate(date, TIME_ZONE, 'MMM d, yyyy h:mm a');
}

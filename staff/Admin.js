/** What the admin pages may call. Every reply is {ok: true, ...} or {ok: false, message, ...}. */

const PROGRAM_SCOPE = 'PROGRAM';
const NOTE_MAX = 5000;
const REASON_MAX = 1000;

/** The order an application moves through. Awards and results are Milestone 5. */
const STATUS_ORDER = ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW', 'IN_COMMITTEE'];

/** Pages 1 to 3 may be corrected. Page 4 is the student's own writing, and page 5 is the signature. */
const LAST_EDITABLE_PAGE = 3;
const EMAIL_FIELD = { name: 'email', page: 1, type: 'email', required: true, label: 'Email' };

const ACTION_LABELS = {
  STATUS_CHANGED: 'Status changed', EDITED: 'Edited', SIGNATURE_CLEARED: 'Signature cleared',
  NOTE_ADDED: 'Note added', NOTE_EDITED: 'Note edited', NOTE_DELETED: 'Note deleted',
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

/** Moves an application back, or forward past a step, with a required reason. */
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

/** Resends an email. kind is RESUME_LINK for a draft, or SUBMITTED for the confirmation. */
function resendEmail(applicantId, kind) {
  const admin = requireAdmin_();
  return reply_(function () {
    const application = requireApplicant_(applicantId);
    if (kind !== resendKind_(application)) stop_('That email does not fit this application’s status.');
    const settings = readSettings_();
    if (!settingDate_(settings.APPLICATIONS_CLOSE)) stop_('Fix APPLICATIONS_CLOSE in the Settings tab first.');
    const sent = kind === 'RESUME_LINK' ? sendResumeLink_(application, settings, admin)
      : sendConfirmation_(application, admin);
    if (!sent) stop_('The email failed. The newest History row says why. Reload this page to see it.');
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
  if (from === 'NOT_ELIGIBLE') {
    // Back to where it was, or earlier.
    position = Math.max(STATUS_ORDER.indexOf(statusBeforeNotEligible_(application.applicantId)), 1);
    moves = STATUS_ORDER.slice(0, position + 1);
  } else if (position < 1) {
    return []; // A draft belongs to the student. Undoing awards and results is Milestone 5.
  } else {
    moves = STATUS_ORDER.filter(function (status) { return status !== from; });
  }
  // Entering references means emailing the counselor and coach, which is Milestone 4.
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

function statusBeforeNotEligible_(applicantId) {
  const moves = readRows_('History').filter(function (row) {
    return row.applicantId === applicantId && row.action === 'STATUS_CHANGED' && row.newValue === 'NOT_ELIGIBLE';
  });
  return moves.length ? moves[moves.length - 1].oldValue : 'SUBMITTED';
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

/** rev goes up by 1 on every save, so a tab the student left open must reload. */
function saveStamp_(application) {
  return { rev: Number(application.rev) + 1, updatedAt: new Date() };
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
    award: String(application.award),
    answers: recordFields_().map(function (field) {
      return { label: field.label, text: displayValue_(field, application[field.name], people) };
    }).concat([
      { label: 'I did not use AI: checked', text: when_(application.noAiAt) },
      { label: 'Accuracy statement: checked', text: when_(application.accuracyAt) },
      { label: 'Terms and conditions: checked', text: when_(application.termsAt) },
      { label: 'Terms version', text: String(application.termsVersion) },
      { label: 'Signature of applicant', text: String(application.signatureName) },
      { label: 'Date of application', text: when_(application.signedAt) },
    ]),
    edit: editable.map(function (field) {
      return { name: field.name, label: field.label, type: field.type, required: field.required,
        value: savedValue_(field, application[field.name]) };
    }),
    choices: choices,
    grades: GRADES,
    roles: PARTICIPATION_ROLES,
    canMarkNotEligible: canMarkNotEligible_(application),
    moves: allowedMoves_(application).map(function (key) { return { id: key, label: statusLabel_(key) }; }),
    moveNote: moveNote_(application).trim(),
    resendKind: resendKind_(application),
    references: referencesView_(id, settings),
    notes: notesView_(id),
    history: historyView_(id, people),
  };
}

function referencesView_(applicantId, settings) {
  const labels = {};
  try {
    JSON.parse(settings.COACH_QUESTIONS).forEach(function (question) { labels[question.key] = question.label; });
  } catch (err) {
    // The Settings check page reports this. The answers still show, by question key.
  }
  return readRows_('References').filter(function (row) { return row.applicantId === applicantId; })
    .map(function (row) {
      const answers = [];
      const add = function (label, value) {
        if (value !== '' && value !== undefined) answers.push({ label: label, text: String(value) });
      };
      add('Academic eligibility met?', row.academicEligible);
      add('Weighted GPA', row.weightedGpa);
      add('Behavior eligibility met?', row.behaviorEligible);
      const coachAnswers = parsed_(row.coachAnswers, {});
      Object.keys(coachAnswers).forEach(function (key) { add(labels[key] || key, coachAnswers[key]); });
      add('Comment', row.comment);
      return {
        title: (row.role === 'COACH' ? 'Head coach: ' : 'Counselor: ') + row.personName,
        state: { SENT: 'Waiting for an answer', SUBMITTED: 'Submitted', REPLACED: 'Replaced', WAIVED: 'Waived' }[
          row.status] || String(row.status),
        sent: when_(row.sentAt),
        submitted: when_(row.submittedAt),
        answers: answers,
      };
    });
}

function notesView_(scope) {
  return readRows_('Notes').filter(function (note) { return note.scope === scope && !note.deletedAt; })
    .map(function (note) {
      return { noteId: String(note.noteId), author: String(note.author), text: String(note.text),
        created: when_(note.createdAt), edited: when_(note.editedAt) };
    }).reverse();
}

/** Newest first. Values are turned into the words an admin sees elsewhere. */
function historyView_(applicantId, people) {
  return readRows_('History').filter(function (row) { return row.applicantId === applicantId; })
    .map(function (row) {
      const field = recordFields_().filter(function (f) { return f.name === row.field; })[0];
      const show = function (value) {
        if (row.field === 'status') return value ? statusLabel_(value) : '';
        return String(hideTokens_(field ? displayValue_(field, value, people) : String(value)));
      };
      const detail = field ? (field.short || field.label) : /^(status|signatureName|note .*)$/.test(row.field) ? '' : row.field;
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

/** Reads saved JSON, or returns the fallback if the cell is blank or was damaged by hand. */
function parsed_(cell, fallback) {
  try {
    return cell ? JSON.parse(cell) : fallback;
  } catch (err) {
    return fallback;
  }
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

function sportsText_(application) {
  return parsed_(application.participation, []).map(function (row) { return row.sport; })
    .filter(function (sport, i, all) { return sport && all.indexOf(sport) === i; }).join(', ');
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

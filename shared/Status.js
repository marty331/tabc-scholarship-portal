/** The nine statuses. No code outside this file may set a status. See docs/SPEC.md, "Statuses and moves". */

const STATUSES = {
  DRAFT: { label: 'Draft', next: ['SUBMITTED'] },
  SUBMITTED: { label: 'Submitted', next: ['IN_REFERENCES', 'NOT_ELIGIBLE'] },
  NOT_ELIGIBLE: { label: 'Not eligible', next: [] },
  IN_REFERENCES: { label: 'In KISD References', next: ['READY_FOR_REVIEW', 'NOT_ELIGIBLE'] },
  READY_FOR_REVIEW: { label: 'Ready for Review', next: ['AWARDED_MEMORIAL', 'IN_COMMITTEE', 'NOT_ELIGIBLE'] },
  AWARDED_MEMORIAL: { label: 'Awarded: Memorial', next: [] },
  IN_COMMITTEE: { label: 'In Committee Scoring', next: ['AWARDED_OTHS', 'NOT_SELECTED', 'NOT_ELIGIBLE'] },
  AWARDED_OTHS: { label: 'Awarded: OTHS ABC', next: [] },
  NOT_SELECTED: { label: 'Not selected', next: [] },
};

/** Adds a new application row as a DRAFT and records it in History. */
function createDraft_(values, actor) {
  withLock_(function () {
    addRow_('Applications', Object.assign({}, values, { status: 'DRAFT' }));
    addHistory_({
      actor: actor, applicantId: values.applicantId, action: 'STATUS_CHANGED', field: 'status', newValue: 'DRAFT',
    });
  });
}

/** Moves an application one step forward, following the table above. */
function moveForward_(applicantId, toStatus, changes, actor, reason) {
  withLock_(function () {
    const application = findRow_('Applications', 'applicantId', applicantId);
    if (!application) throw new Error('No application has the ID ' + applicantId + '.');
    const from = application.status;
    if (!STATUSES[from] || STATUSES[from].next.indexOf(toStatus) < 0) {
      throw new Error('An application cannot move from ' + from + ' to ' + toStatus + '.');
    }
    changeStatus_(application, toStatus, changes, actor, reason);
  });
}

/**
 * Saves a new status with the changes that go with it, and records the move and its reason.
 * It does not check whether the move is allowed. The caller does that, inside the same lock.
 */
function changeStatus_(application, toStatus, changes, actor, reason) {
  if (!STATUSES[toStatus]) throw new Error('There is no status named ' + toStatus + '.');
  withLock_(function () {
    // The status is written last, so a half-finished write never looks finished.
    updateRow_('Applications', application.applicantId, Object.assign({}, changes, { status: toStatus }));
    addHistory_({
      actor: actor, applicantId: application.applicantId, action: 'STATUS_CHANGED',
      field: 'status', oldValue: application.status, newValue: toStatus, reason: reason,
    });
  });
}

/** rev goes up by 1 on every save, so a tab the student left open must reload. */
function saveStamp_(application) {
  return { rev: Number(application.rev) + 1, updatedAt: new Date() };
}


/** The two references each application needs. */
const REFERENCE_ROLES = {
  COUNSELOR: { label: 'Counselor', column: 'counselorId', template: 'COUNSELOR_REQUEST' },
  COACH: { label: 'Head coach', column: 'coachId', template: 'COACH_REQUEST' },
};

/** The request that counts now for one role, or null. Replaced requests never count. */
function currentReference_(applicantId, role) {
  const rows = readRows_('References').filter(function (row) {
    return row.applicantId === applicantId && row.role === role && row.status !== 'REPLACED';
  });
  return rows.length ? rows[rows.length - 1] : null;
}

function referenceDone_(reference) {
  return Boolean(reference) && (reference.status === 'SUBMITTED' || reference.status === 'WAIVED');
}

/** Adds a request with a new private link, copying the person's details, and records it. Returns the new row. */
function addReference_(applicantId, role, person, actor) {
  const reference = {
    referenceId: Utilities.getUuid(), applicantId: applicantId, role: role,
    personId: person.personId, personName: person.name, personEmail: String(person.email).trim(),
    token: Utilities.getUuid() + Utilities.getUuid(), status: 'SENT', sentAt: new Date(), reminderCount: 0,
  };
  withLock_(function () {
    addRow_('References', reference);
    addHistory_({ actor: actor, applicantId: applicantId, action: 'REFERENCE_REQUESTED', field: role,
      newValue: person.name });
  });
  return reference;
}

/** Saves a reference's new status with the changes that go with it, and records it with any reason. */
function changeReferenceStatus_(reference, toStatus, changes, actor, reason) {
  withLock_(function () {
    updateRow_('References', reference.referenceId, Object.assign({}, changes, { status: toStatus }));
    addHistory_({ actor: actor, applicantId: reference.applicantId, action: 'REFERENCE_' + toStatus,
      field: reference.role, oldValue: reference.personName, reason: reason });
  });
}

/**
 * Status rule 2: once both references are submitted or waived and there is no hold, the application moves to
 * Ready for Review. Rule 1 still applies, so a full scholarship stops the move. Returns true if it moved.
 */
function applyReferenceRule_(applicantId, actor) {
  return withLock_(function () {
    const application = findRow_('Applications', 'applicantId', applicantId);
    const ready = application.status === 'IN_REFERENCES' && !application.holdReason &&
      application.fullScholarship !== 'Yes' && Object.keys(REFERENCE_ROLES).every(function (role) {
      return referenceDone_(currentReference_(applicantId, role));
    });
    if (ready) moveForward_(applicantId, 'READY_FOR_REVIEW', saveStamp_(application), actor, 'Both references are done');
    return ready;
  });
}

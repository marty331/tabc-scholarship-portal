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

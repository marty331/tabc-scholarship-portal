/** Memorial awards, the committee round and its paper results. Undoing any of these uses moveStatus. */

const OTHS_AWARD = 'OTHS ABC';

/** Gives a Memorial award. Each Memorial award can be held by one person. */
function awardMemorial(applicantId, awardName) {
  const admin = requireAdmin_();
  return reply_(function () {
    if (memorialAwards_(readSettings_()).indexOf(awardName) < 0) stop_('Choose one of the Memorial awards.');
    withLock_(function () {
      const application = requireApplicant_(applicantId);
      requireAwardable_(application, 'READY_FOR_REVIEW');
      const holder = readRows_('Applications').filter(function (row) {
        return row.status === 'AWARDED_MEMORIAL' && row.award === awardName;
      })[0];
      if (holder) stop_(holder.applicantId + ' already has this award. Undo that award first.');
      giveAward_(application, 'AWARDED_MEMORIAL', awardName, admin);
    });
    return recordReply_(applicantId, 'Awarded: ' + awardName + '.');
  });
}

/** Moves everyone who is Ready for Review into committee scoring. The page asks for a confirmation first. */
function openCommitteeRound() {
  const admin = requireAdmin_();
  return reply_(function () {
    const waiting = readRows_('Applications').filter(function (row) { return row.status === 'READY_FOR_REVIEW'; });
    let moved = 0;
    waiting.forEach(function (row) {
      // One lock per student, so other admins are not kept waiting for the whole list.
      withLock_(function () {
        const application = requireApplicant_(row.applicantId);
        const ready = application.status === 'READY_FOR_REVIEW' && !application.holdReason && !hasFullScholarship_(application);
        if (!ready) return;
        moveForward_(application.applicantId, 'IN_COMMITTEE', saveStamp_(application), admin, 'Committee round opened');
        moved++;
      });
    });
    const skipped = waiting.length - moved;
    return { ok: true, message: 'Moved to ' + statusLabel_('IN_COMMITTEE') + ': ' + moved + '.' +
      (skipped ? ' Skipped: ' + skipped + ', because of a full scholarship, a hold or a change made just now.' : '') };
  });
}

/** Records a paper result: AWARDED_OTHS or NOT_SELECTED. */
function recordResult(applicantId, result) {
  const admin = requireAdmin_();
  return reply_(function () {
    if (result !== 'AWARDED_OTHS' && result !== 'NOT_SELECTED') stop_('Choose Awarded or Not selected.');
    withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (result === 'AWARDED_OTHS') {
        requireAwardable_(application, 'IN_COMMITTEE');
        giveAward_(application, result, OTHS_AWARD, admin);
      } else {
        requireStatus_(application, 'IN_COMMITTEE');
        moveForward_(applicantId, result, saveStamp_(application), admin);
      }
    });
    return recordReply_(applicantId, 'Recorded: ' + statusLabel_(result) + '.');
  });
}

/** The Memorial award names from Settings. */
function memorialAwards_(settings) {
  const list = parsed_(settings.MEMORIAL_AWARDS, []);
  return Array.isArray(list) ? list.filter(function (name) { return typeof name === 'string' && name.trim(); }) : [];
}

function hasFullScholarship_(application) {
  return String(application.fullScholarship).trim() === 'Yes';
}

function requireStatus_(application, status) {
  if (application.status !== status) stop_('This works only while the application is ' + statusLabel_(status) + '.');
}

/** Status rule 1: nobody with a full scholarship can receive an award. */
function requireAwardable_(application, status) {
  requireStatus_(application, status);
  if (hasFullScholarship_(application)) stop_('The full scholarship answer is Yes, so this student cannot receive an award.');
}

/** Moves to an award status and records both the move and the award. */
function giveAward_(application, toStatus, awardName, admin) {
  moveForward_(application.applicantId, toStatus,
    Object.assign(saveStamp_(application), { award: awardName, awardedAt: new Date() }), admin);
  addHistory_({ actor: admin, applicantId: application.applicantId, action: 'AWARD_GIVEN', newValue: awardName });
}

/** The award buttons that fit this application right now. */
function awardActions_(application, settings) {
  const allowed = !hasFullScholarship_(application);
  const inCommittee = application.status === 'IN_COMMITTEE';
  return {
    memorials: allowed && application.status === 'READY_FOR_REVIEW'
      ? memorialAwards_(settings).map(function (name) { return { id: name, label: name }; }) : [],
    results: (inCommittee && allowed ? ['AWARDED_OTHS'] : []).concat(inCommittee ? ['NOT_SELECTED'] : [])
      .map(function (key) { return { id: key, label: statusLabel_(key) }; }),
  };
}

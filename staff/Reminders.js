/** Daily reminder emails to counselors and coaches who have not answered. */

const REMINDER_HOUR = 8;

/** Creates the daily reminder timer. Running it again does not add a second one. */
function installTriggers() {
  requireOwner_();
  const exists = ScriptApp.getProjectTriggers().some(function (trigger) {
    return trigger.getHandlerFunction() === 'sendReminders';
  });
  if (!exists) {
    ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(REMINDER_HOUR).inTimezone(TIME_ZONE).create();
  }
  console.log(exists ? 'The daily reminder timer was already there.' : 'The daily reminder timer is ready.');
}

/**
 * Emails every reference that is due. A timer has no signed-in admin, so this skips requireAdmin_().
 * It takes no input, returns nothing, and sends only reminders that are due.
 */
function sendReminders() {
  const settings = readSettings_();
  const broken = settingProblems_(settings).filter(function (key) {
    return ['REFERENCES_CLOSE', 'REMINDER_AFTER_DAYS', 'REMINDER_MAX'].indexOf(key) >= 0;
  });
  if (broken.length) throw new Error('No reminders were sent. Fix these in the Settings tab: ' + broken.join(', '));

  // The lock covers the whole run, so two runs at once cannot both send the same reminder.
  withLock_(function () {
    let sent = 0;
    readRows_('References').forEach(function (row) {
      // Read again just before sending, in case this person has answered since the run began.
      const reference = findRow_('References', 'referenceId', row.referenceId);
      if (!reference || !reminderDue_(reference, settings, new Date())) return;
      const application = findRow_('Applications', 'applicantId', reference.applicantId);
      if (!application || application.status !== 'IN_REFERENCES') return;
      // A failed email is logged but not counted, so it is tried again on the next run.
      if (!sendReferenceEmail_('REFERENCE_REMINDER', reference, application, settings, 'reminder timer')) return;
      updateRow_('References', reference.referenceId,
        { lastReminderAt: new Date(), reminderCount: Number(reference.reminderCount) + 1 });
      sent++;
    });
    console.log('Reminders sent: ' + sent);
  });
}

/** Due when it is unanswered, the deadline is ahead, the maximum is not reached, and enough days have passed. */
function reminderDue_(reference, settings, now) {
  if (reference.status !== 'SENT' || !referencesOpen_(settings, now)) return false;
  if (Number(reference.reminderCount) >= Number(settings.REMINDER_MAX)) return false;
  const last = new Date(reference.lastReminderAt || reference.sentAt);
  if (isNaN(last.getTime())) return false;
  return daysBetween_(last, now) >= Math.max(1, Number(settings.REMINDER_AFTER_DAYS));
}

/** Calendar days in Central time, so the hour an email was sent does not matter. */
function daysBetween_(from, to) {
  const day = function (date) {
    return Date.parse(Utilities.formatDate(date, TIME_ZONE, 'yyyy-MM-dd') + 'T00:00:00Z') / (24 * 60 * 60 * 1000);
  };
  return day(to) - day(from);
}

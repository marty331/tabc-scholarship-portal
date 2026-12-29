/** Full and redacted print pages. */

/**
 * The only application answers a redacted packet shows. A column that is not listed here stays hidden, so a new
 * column can never leak by accident. Until TABC decides, these also stay hidden: participation (role and sport),
 * collegePlan and otherScholarships. To show one, add it here and record the decision in docs/DECISIONS.md.
 */
const REDACTED_FIELDS = ['athleticsGrades', 'collegeAccepted', 'major', 'honors', 'activities', 'proudest', 'memory', 'essay'];

const REMOVED = '[removed]';
const MASK_WORDS_MAX = 1000;
/** Parts of a name that are ordinary words. Hiding "coach" would damage most essays. */
const NAME_TITLES = ['mr', 'mrs', 'ms', 'miss', 'dr', 'coach', 'jr', 'sr', 'ii', 'iii', 'iv'];

/** Returns print packets. mode is full or redacted. A redacted packet never contains a hidden value. */
function getPrintView(mode, applicantIds) {
  requireAdmin_();
  return reply_(function () {
    if (mode !== 'full' && mode !== 'redacted') stop_('Choose full or redacted.');
    if (!Array.isArray(applicantIds) || !applicantIds.length) stop_('There is nobody to print.');
    // Each tab is read once, however many packets there are.
    const tabs = {
      applications: readRows_('Applications'), references: readRows_('References'), people: readRows_('People'),
      notes: mode === 'full' ? readRows_('Notes') : [], history: mode === 'full' ? readRows_('History') : [],
      settings: readSettings_(), labels: peopleLabels_(),
    };
    const packets = applicantIds.map(function (id) {
      const application = tabs.applications.filter(function (row) { return row.applicantId === id; })[0];
      if (!application) stop_('No application has that ID.');
      return mode === 'full' ? fullPacket_(application, tabs) : redactedPacket_(application, tabs);
    });
    return { ok: true, packets: packets };
  });
}

/** Saves extra words to hide in redacted print, separated by commas or new lines. */
function setMaskWords(applicantId, words) {
  const admin = requireAdmin_();
  return reply_(function () {
    const text = splitMaskWords_(typeof words === 'string' ? words : '').join(', ');
    if (text.length > MASK_WORDS_MAX) stop_('Use ' + MASK_WORDS_MAX + ' characters or fewer.');
    withLock_(function () {
      const application = requireApplicant_(applicantId);
      if (application.status === 'DRAFT') stop_('This is still a draft, so only the student can change it.');
      const saved = updateRow_('Applications', applicantId, { maskWords: text });
      if (!saved.length) return;
      updateRow_('Applications', applicantId, saveStamp_(application));
      addHistory_({ actor: admin, applicantId: applicantId, action: 'MASK_WORDS_CHANGED',
        oldValue: saved[0].oldValue, newValue: text });
    });
    return recordReply_(applicantId, text ? 'Words to hide were saved.' : 'There are no extra words to hide.');
  });
}

/** Everything on the record: details, answers, references, notes and history. */
function fullPacket_(application, tabs) {
  const id = String(application.applicantId);
  const facts = [
    { label: 'Status', text: statusLabel_(application.status) },
    { label: 'Submitted', text: when_(application.submittedAt) },
    { label: 'On hold because', text: String(application.holdReason) },
    { label: 'Not eligible because', text: String(application.notEligibleReason) },
    { label: 'Award', text: String(application.award) },
  ].filter(function (fact) { return fact.text; });
  const references = referencesView_(id, tabs.settings, tabs.references).map(function (reference) {
    return { title: reference.title, items: [{ label: 'Form', text: reference.state }].concat(reference.answers) };
  });
  const notes = notesView_(id, tabs.notes).map(function (note) {
    return { label: note.author + ', ' + note.created, text: note.text };
  });
  const history = historyView_(id, tabs.labels, tabs.history).map(function (event) {
    const change = [event.oldValue, event.newValue].filter(Boolean).join(' → ');
    return { label: event.at + ' · ' + event.actor,
      text: event.what + (change ? ' (' + change + ')' : '') + (event.reason ? '. Reason: ' + event.reason : '') };
  });
  return {
    applicantId: id,
    heading: (application.fullName || '(no name yet)') + ' · ' + id,
    sections: [{ title: 'Application', items: facts.concat(recordAnswers_(application, tabs.labels)) }]
      .concat(references, notes.length ? { title: 'Notes', items: notes } : [], { title: 'History', items: history }),
  };
}

/** Only REDACTED_FIELDS and the counselor's and coach's answers, with names replaced by [removed]. */
function redactedPacket_(application, tabs) {
  const id = String(application.applicantId);
  const all = tabs.references.filter(function (row) { return row.applicantId === id; });
  const mask = masker_(wordsToHide_(application, all, tabs.people));
  const answers = REDACTED_FIELDS.map(function (name) {
    const field = FORM_FIELDS.filter(function (f) { return f.name === name; })[0];
    const text = displayValue_(field, application[name], {});
    // Grades and Yes or No were picked from a list, so there is nothing to hide in them.
    return { label: field.label, text: field.type === 'grades' || field.type === 'yesNo' ? text : mask(text) };
  });
  const forms = Object.keys(REFERENCE_ROLES).map(function (role) {
    const current = all.filter(function (row) { return row.role === role && row.status !== 'REPLACED'; }).pop();
    return { title: REFERENCE_ROLES[role].label + ' form', items: redactedReference_(role, current, tabs.settings, mask) };
  });
  return { applicantId: id, heading: id, sections: [{ title: 'Application', items: answers }].concat(forms) };
}

function redactedReference_(role, reference, settings, mask) {
  if (!reference || reference.status !== 'SUBMITTED') {
    return [{ label: 'Form', text: reference && reference.status === 'WAIVED' ? 'Waived' : 'Not received' }];
  }
  // Yes, No, the GPA and ratings are shown as they are. Only typed text can hold a name.
  const items = role === 'COACH' ? coachItems_(reference, settings).map(function (item) {
    return { label: item.label, text: typeof item.value === 'number' ? String(item.value) : mask(String(item.value)) };
  }) : [
    { label: 'Academic eligibility met?', text: String(reference.academicEligible) },
    { label: 'Weighted GPA', text: String(reference.weightedGpa) },
    { label: 'Behavior eligibility met?', text: String(reference.behaviorEligible) },
  ];
  return items.concat({ label: 'Comment', text: mask(String(reference.comment)) });
}

/** Everything to hide for one student: names, contact details and the extra words an admin added. */
function wordsToHide_(application, references, people) {
  const chosen = people.filter(function (person) {
    return person.personId === application.coachId || person.personId === application.counselorId;
  }).map(function (person) { return person.name; });
  // Anyone who was asked counts, even if they were replaced later.
  const asked = references.map(function (reference) { return reference.personName; });
  const names = [application.fullName, application.signatureName, application.parent1Name, application.parent2Name]
    .concat(chosen, asked).map(function (name) { return String(name || '').trim(); });
  const parts = names.reduce(function (list, name) {
    return list.concat(name.split(/\s+/), name.split(/[\s\-‐-―]+/));
  }, []).map(function (part) { return part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); })
    // A single initial, such as A, would hide ordinary words.
    .filter(function (part) { return part.length > 1 && NAME_TITLES.indexOf(part.toLowerCase()) < 0; });
  const contacts = [application.email, application.studentId, application.phone, application.parent1Email,
    application.parent2Email].map(function (value) { return String(value || '').trim(); });
  return names.concat(parts, contacts, splitMaskWords_(String(application.maskWords || '')))
    .filter(function (word, i, all) { return word && all.indexOf(word) === i; });
}

function splitMaskWords_(text) {
  return text.split(/[,\n]/).map(function (word) { return word.trim().replace(/\s+/g, ' '); })
    .filter(function (word, i, all) { return word && all.indexOf(word) === i; });
}

/**
 * Returns a function that replaces whole words with [removed]. It ignores capitals and accents, treats straight
 * and curly apostrophes as the same, and also catches a plural s, as in "the Smiths".
 */
function masker_(words) {
  const patterns = words.slice().sort(function (a, b) { return b.length - a.length; }).map(function (word) {
    return Array.from(word.normalize('NFD').replace(/\p{M}/gu, '')).map(function (character) {
      if (/\s/.test(character)) return '\\s+';
      if (/['’‘]/.test(character)) return "['’‘]";
      if (/[\p{L}\p{N}]/u.test(character)) return character + '\\p{M}*';
      return character.replace(/[\\^$.*+?()[\]{}|\/]/g, '\\$&');
    }).join('');
  }).filter(Boolean);
  if (!patterns.length) return function (text) { return text; };
  const all = new RegExp('(?<![\\p{L}\\p{N}\\p{M}])(?:' + patterns.join('|') + ')s?(?![\\p{L}\\p{N}\\p{M}])', 'giu');
  return function (text) { return text.normalize('NFD').replace(all, REMOVED).normalize('NFC'); };
}

/** Who the print page is for, from its address. Anything unclear prints redacted, or prints nobody. */
function printRequest_(parameters) {
  const applications = readRows_('Applications');
  const chosen = applications.filter(function (row) {
    return parameters.id ? row.applicantId === parameters.id : Boolean(STATUSES[parameters.status]) && row.status === parameters.status;
  }).map(function (row) { return String(row.applicantId); }).sort();
  return {
    mode: parameters.mode === 'full' ? 'full' : 'redacted',
    ids: chosen,
    // The browser suggests the page title as the PDF name, so it never holds a student's name.
    title: parameters.id && chosen.length ? chosen[0] : 'TABC packets',
  };
}

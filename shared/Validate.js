/** What the application form asks, and the rules for each answer. The server always has the final say. */

const GRADES = ['9', '10', '11', '12'];
const PARTICIPATION_ROLES = ['Athlete', 'Trainer', 'Manager'];
const ESSAY_MAX_WORDS = 500;
/** Keeps an unfinished essay well inside what one Sheet cell can hold. */
const ESSAY_MAX_CHARACTERS = 10000;
const MAX_PARTICIPATION_ROWS = 20;

/**
 * Pages 1 to 4 of the form, in order. A draft may only save these columns.
 * short is the name used in messages when the label is long.
 */
const FORM_FIELDS = [
  { name: 'fullName', page: 1, type: 'text', max: 100, required: true, label: 'Name' },
  { name: 'studentId', page: 1, type: 'text', max: 20, required: true, label: 'Student ID' },
  { name: 'phone', page: 1, type: 'phone', required: true, label: 'Phone' },
  { name: 'parent1Name', page: 1, type: 'text', max: 100, required: true, label: 'Parent #1 name' },
  { name: 'parent1Email', page: 1, type: 'email', required: true, label: 'Parent #1 email' },
  { name: 'parent2Name', page: 1, type: 'text', max: 100, required: false, label: 'Parent #2 name' },
  { name: 'parent2Email', page: 1, type: 'email', required: false, label: 'Parent #2 email' },
  { name: 'athleticsGrades', page: 2, type: 'grades', required: true,
    label: 'Years participated in athletics at OTHS' },
  { name: 'participation', page: 2, type: 'participation', required: true, label: 'How did you take part?' },
  { name: 'coachId', page: 2, type: 'coach', required: true, label: 'Head coach',
    note: 'If you took part in more than one sport, select just one head coach' },
  { name: 'counselorId', page: 2, type: 'counselor', required: true, label: 'OTHS counselor' },
  { name: 'collegePlan', page: 3, type: 'text', max: 200, required: true, short: 'School you plan to attend',
    label: 'What school are you planning to attend in the fall?' },
  { name: 'collegeAccepted', page: 3, type: 'yesNo', required: true, label: 'Have you been accepted?' },
  { name: 'major', page: 3, type: 'text', max: 200, required: true, label: 'Major or career field of interest' },
  { name: 'fullScholarship', page: 3, type: 'yesNo', required: true, short: 'Full scholarship',
    label: 'Are you receiving a full academic or athletic scholarship?' },
  { name: 'otherScholarships', page: 3, type: 'longText', required: true, short: 'Other scholarships',
    label: 'List any academic and/or athletic scholarships you are receiving', note: '“None” is fine' },
  { name: 'honors', page: 4, type: 'longText', required: true, short: 'Honors and awards',
    label: 'List academic and/or athletic honors/awards received in HS', note: '“None” is fine' },
  { name: 'activities', page: 4, type: 'longText', required: true, short: 'Activities',
    label: 'List extracurricular activities you participated in during HS (including work experience and/or ' +
      'community service)', note: '“None” is fine' },
  { name: 'proudest', page: 4, type: 'longText', required: true, short: 'Proudest accomplishments',
    label: 'From the list above, what accomplishments are you most proud of and why?' },
  { name: 'memory', page: 4, type: 'longText', required: true, short: 'Favorite OTHS memory',
    label: 'What is your favorite OTHS memory and why?' },
  { name: 'essay', page: 4, type: 'essay', required: true, short: 'Essay',
    label: 'Elaborate on how participating in OTHS Athletic program(s) have shaped your character and how those ' +
      'experiences will contribute to your success in future endeavors.' },
];

/** Counts words. The page uses this same function, so both always agree. */
function countWords_(text) {
  const trimmed = String(text).trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

function isEmail_(text) {
  return text.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(text);
}

/** The active column may be a checkbox, TRUE or Yes. Anything else, blank included, is not active. */
function isActive_(value) {
  return ['true', 'yes'].indexOf(String(value).trim().toLowerCase()) >= 0;
}

/** The coaches, counselors, sports and length limit that answers are checked against. */
function formChoices_(settings) {
  const active = readRows_('People').filter(function (person) { return isActive_(person.active); });
  const choicesFor = function (role) {
    return active.filter(function (person) { return person.role === role; }).map(personChoice_)
      .sort(function (a, b) { return a.label.localeCompare(b.label); });
  };
  const sports = active.filter(function (person) { return person.role === 'COACH'; })
    .map(function (person) { return String(person.sport).trim(); })
    .filter(function (sport, i, all) { return sport && all.indexOf(sport) === i; })
    .sort();
  return {
    coach: choicesFor('COACH'),
    counselor: choicesFor('COUNSELOR'),
    sports: sports,
    longTextMax: Number(settings.LONG_TEXT_MAX),
  };
}

/** One option for a list. It carries the name and sport only, never the person's email. */
function personChoice_(person) {
  const sport = String(person.sport).trim();
  return { id: String(person.personId), label: String(person.name) + (sport ? ' (' + sport + ')' : '') };
}

/** Keeps a chosen coach or counselor readable on the confirmation after they leave the active list. */
function keepChosenPeople_(choices, application) {
  [['coach', application.coachId], ['counselor', application.counselorId]].forEach(function (pair) {
    const listed = choices[pair[0]].some(function (choice) { return choice.id === pair[1]; });
    const person = listed ? null : findRow_('People', 'personId', pair[1]);
    if (person) choices[pair[0]].push(personChoice_(person));
  });
}

/** Turns a saved cell into what the form shows: a list for grades and participation, otherwise text. */
function formValue_(field, cell) {
  const text = String(cell === null || cell === undefined ? '' : cell);
  if (field.type === 'grades') return text ? text.split(',') : [];
  if (field.type === 'participation') return text ? JSON.parse(text) : [];
  return text;
}

/**
 * Checks length and format only, so half-finished answers pass.
 * Returns {cell} with the text to save, or {problem} with what is wrong.
 */
function checkField_(field, value, choices) {
  if (field.type === 'grades') return checkGrades_(value);
  if (field.type === 'participation') return checkParticipation_(value, choices);
  if (typeof value !== 'string') return { problem: 'This answer could not be read.' };

  if (field.type === 'longText' || field.type === 'essay') {
    const text = value.replace(/\r\n?/g, '\n');
    const max = field.type === 'essay' ? ESSAY_MAX_CHARACTERS : choices.longTextMax;
    if (text.length > max) return { problem: 'Use ' + max + ' characters or fewer. This has ' + text.length + '.' };
    return { cell: text };
  }

  const text = value.trim();
  if (text === '') return { cell: '' };
  if (field.type === 'text') {
    return text.length > field.max ? { problem: 'Use ' + field.max + ' characters or fewer.' } : { cell: text };
  }
  if (field.type === 'email') {
    const email = text.toLowerCase();
    return isEmail_(email) ? { cell: email } : { problem: 'Enter a complete email address.' };
  }
  if (field.type === 'phone') {
    const digits = text.replace(/[\s().-]/g, '');
    return /^\d{10}$/.test(digits) ? { cell: digits } : { problem: 'Enter 10 digits, with the area code.' };
  }
  if (field.type === 'yesNo') {
    return text === 'Yes' || text === 'No' ? { cell: text } : { problem: 'Choose Yes or No.' };
  }
  const known = choices[field.type].some(function (choice) { return choice.id === text; });
  return known ? { cell: text } : { problem: 'Pick someone from the list.' };
}

function checkGrades_(value) {
  const valid = Array.isArray(value) && value.every(function (grade) { return GRADES.indexOf(grade) >= 0; });
  if (!valid) return { problem: 'Choose from grades 9, 10, 11 and 12.' };
  return { cell: GRADES.filter(function (grade) { return value.indexOf(grade) >= 0; }).join(',') };
}

/** A row may be missing its role or sport in a draft. Empty rows are dropped. */
function checkParticipation_(value, choices) {
  const valid = Array.isArray(value) && value.every(function (row) {
    return row && (row.role === '' || PARTICIPATION_ROLES.indexOf(row.role) >= 0) &&
      (row.sport === '' || choices.sports.indexOf(row.sport) >= 0);
  });
  if (!valid) return { problem: 'Pick each role and sport from the lists.' };
  if (value.length > MAX_PARTICIPATION_ROWS) {
    return { problem: 'List ' + MAX_PARTICIPATION_ROWS + ' or fewer.' };
  }
  const rows = value.filter(function (row) { return row.role || row.sport; })
    .map(function (row) { return { role: row.role, sport: row.sport }; });
  return { cell: rows.length ? JSON.stringify(rows) : '' };
}

function problem_(field, message) {
  return { field: field.name, page: field.page, message: (field.short || field.label) + ': ' + message };
}

/** Checks the fields sent with a draft. Returns {cells, problems}. */
function checkDraft_(fields, choices) {
  const cells = {};
  const problems = [];
  FORM_FIELDS.forEach(function (field) {
    if (!Object.prototype.hasOwnProperty.call(fields, field.name)) return;
    const result = checkField_(field, fields[field.name], choices);
    if (result.problem) problems.push(problem_(field, result.problem));
    else cells[field.name] = result.cell;
  });
  return { cells: cells, problems: problems };
}

/** What is wrong with one finished answer, or '' if nothing is. */
function answerProblem_(field, value, choices) {
  const result = checkField_(field, value, choices);
  if (result.problem) return result.problem;
  if (field.required && result.cell.trim() === '') return 'This is required.';
  if (field.type === 'participation' && value.some(function (row) { return !row.role || !row.sport; })) {
    return 'Pick both a role and a sport on every line.';
  }
  if (field.type === 'essay' && countWords_(value) > ESSAY_MAX_WORDS) {
    return 'Use ' + ESSAY_MAX_WORDS + ' words or less. This has ' + countWords_(value) + '.';
  }
  return '';
}

/** Parent #2 is optional, but needs both a name and an email. Returns a list of problems. */
function parentTwoProblems_(application) {
  if (Boolean(application.parent2Name) === Boolean(application.parent2Email)) return [];
  return [{ field: application.parent2Name ? 'parent2Email' : 'parent2Name', page: 1,
    message: 'Parent #2: Enter both a name and an email, or leave both blank.' }];
}

/** Every reason a saved application cannot be submitted, all at once. */
function submissionProblems_(application, choices) {
  const problems = [];
  FORM_FIELDS.forEach(function (field) {
    const value = formValue_(field, application[field.name]);
    let message = answerProblem_(field, value, choices);
    if (!message && field.name === 'fullScholarship' && value.trim() === 'Yes') {
      message = 'Students receiving a full academic or athletic scholarship cannot apply.';
    }
    if (message) problems.push(problem_(field, message));
  });
  return problems.concat(parentTwoProblems_(application));
}

/** Checks page 5: the three boxes, the signature, and that the wording shown is still the current wording. */
function signoffProblems_(signoff, settings) {
  const given = signoff || {};
  const problems = [];
  const add = function (field, message) { problems.push({ field: field, page: 5, message: message }); };
  if (given.noAi !== true) add('noAi', 'Check the box that says you did not use AI.');
  if (given.accuracy !== true) add('accuracy', 'Check the accuracy statement box.');
  if (given.terms !== true) add('terms', 'Check the box to agree to the terms and conditions.');
  const signature = typeof given.signatureName === 'string' ? given.signatureName.trim() : '';
  if (!signature) add('signatureName', 'Signature: Type your full name.');
  if (signature.length > 100) add('signatureName', 'Signature: Use 100 characters or fewer.');
  if (String(given.termsVersion) !== String(settings.TERMS_VERSION)) {
    add('terms', 'The terms changed while this page was open. Reload the page and read them again.');
  }
  return problems;
}

/** Reads saved JSON, or returns the fallback if the cell is blank or was damaged by hand. */
function parsed_(cell, fallback) {
  try {
    return cell ? JSON.parse(cell) : fallback;
  } catch (err) {
    return fallback;
  }
}

/** Lists an applicant's sports, each once. */
function sportsText_(application) {
  return parsed_(application.participation, []).map(function (row) { return row.sport; })
    .filter(function (sport, i, all) { return sport && all.indexOf(sport) === i; }).join(', ');
}


const REFERENCE_TEXT_MAX = 1500;
const MAX_GPA = 6;

/** The coach questions from Settings, or null if any of them is incomplete or repeated. */
function coachQuestions_(settings) {
  const list = parsed_(settings.COACH_QUESTIONS, null);
  const valid = Array.isArray(list) && list.length > 0 && list.every(function (question, i) {
    return question && typeof question.key === 'string' && question.key &&
      typeof question.label === 'string' && question.label.trim() &&
      ['RATING_1_TO_5', 'TEXT'].indexOf(question.type) >= 0 &&
      list.findIndex(function (other) { return other && other.key === question.key; }) === i;
  });
  return valid ? list : null;
}

/** What a counselor or coach is asked. The optional comment and the accuracy box are added by the page. */
function referenceQuestions_(role, settings) {
  if (role === 'COACH') {
    return coachQuestions_(settings).map(function (question) {
      return { key: question.key, label: question.label, type: question.type };
    });
  }
  return [
    { key: 'academicEligible', label: 'Academic eligibility met?', type: 'YES_NO' },
    { key: 'weightedGpa', label: 'Weighted GPA, a number from 0 to 6', type: 'GPA' },
    { key: 'behaviorEligible', label: 'Behavior eligibility met?', type: 'YES_NO' },
  ];
}

/** Checks one reference answer. Returns {value} to save, or {problem}. */
function checkReferenceAnswer_(question, given) {
  const text = typeof given === 'string' ? given.trim() : '';
  if (!text) return { problem: 'This is required.' };
  if (question.type === 'YES_NO') {
    return text === 'Yes' || text === 'No' ? { value: text } : { problem: 'Choose Yes or No.' };
  }
  if (question.type === 'GPA') {
    const valid = /^\d{1,2}(\.\d{1,4})?$/.test(text) && Number(text) <= MAX_GPA;
    return valid ? { value: Number(text) } : { problem: 'Enter a number from 0 to ' + MAX_GPA + ', such as 4.25.' };
  }
  if (question.type === 'RATING_1_TO_5') {
    return /^[1-5]$/.test(text) ? { value: Number(text) } : { problem: 'Choose a number from 1 to 5.' };
  }
  return text.length <= REFERENCE_TEXT_MAX ? { value: text }
    : { problem: 'Use ' + REFERENCE_TEXT_MAX + ' characters or fewer.' };
}

/** Checks a whole reference form. given: {answers, comment, attested}. Returns {cells, problems}. */
function checkReference_(role, given, settings) {
  const form = given && typeof given === 'object' ? given : {};
  const answers = form.answers && typeof form.answers === 'object' ? form.answers : {};
  const values = {};
  const problems = [];
  referenceQuestions_(role, settings).forEach(function (question) {
    const result = checkReferenceAnswer_(question, answers[question.key]);
    if (result.problem) problems.push({ field: question.key, message: question.label + ': ' + result.problem });
    else values[question.key] = result.value;
  });
  const comment = typeof form.comment === 'string' ? form.comment.trim() : '';
  if (comment.length > REFERENCE_TEXT_MAX) {
    problems.push({ field: 'comment', message: 'Comment: Use ' + REFERENCE_TEXT_MAX + ' characters or fewer.' });
  }
  if (form.attested !== true) {
    problems.push({ field: 'attested', message: 'Check the box to confirm the information is accurate.' });
  }
  const cells = role === 'COACH' ? { coachAnswers: JSON.stringify(values) } : values;
  return { cells: Object.assign({}, cells, { comment: comment }), problems: problems };
}

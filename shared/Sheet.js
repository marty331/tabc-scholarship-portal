/** The only code that reads or writes the Sheet. See docs/SPEC.md, "Reading and writing safely". */

let lockDepth_ = 0;

/**
 * Runs fn while holding the script lock. This lock covers one project only: it does not
 * coordinate the public and staff projects, which is why each row has one writer.
 */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (lockDepth_ === 0) lock.waitLock(20000);
  lockDepth_++;
  try {
    return fn();
  } finally {
    lockDepth_--;
    if (lockDepth_ === 0) {
      try {
        SpreadsheetApp.flush();
      } finally {
        lock.releaseLock();
      }
    }
  }
}

function spreadsheet_() {
  env_();
  return SpreadsheetApp.openById(requiredProperty_('SHEET_ID'));
}

function tab_(tabName) {
  const sheet = spreadsheet_().getSheetByName(tabName);
  if (!sheet) throw new Error('The ' + tabName + ' tab is missing. Run setupSheet().');
  return sheet;
}

/** Row 1 as a list of names, blanks included, so that index + 1 is the column number. */
function headers_(sheet) {
  const width = sheet.getLastColumn();
  if (width === 0) return [];
  const names = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  names.forEach(function (name, i) {
    if (name && names.indexOf(name) !== i) {
      throw new Error('The ' + sheet.getName() + ' tab has two columns named ' + name + '.');
    }
  });
  return names;
}

function columnNumber_(headers, tabName, column) {
  const index = column ? headers.indexOf(column) : -1;
  if (index < 0) throw new Error('The ' + tabName + ' tab has no column named ' + column + '.');
  return index + 1;
}

/** Text gets a leading apostrophe, so =1+1 is not a formula and 00123 keeps its zeros. */
function toCell_(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (isDate_(value)) return "'" + value.toISOString();
  if (typeof value === 'string') return "'" + value;
  throw new Error('Only text, numbers, dates and true/false can be saved.');
}

function isDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]';
}

/** Every row that is not blank, as objects keyed by column name. */
function readRows_(tabName) {
  const sheet = tab_(tabName);
  const headers = headers_(sheet);
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, headers.length).getValues()
    .filter(function (cells) {
      return cells.some(function (cell) { return cell !== ''; });
    })
    .map(function (cells) {
      const row = {};
      headers.forEach(function (name, i) {
        if (name) row[name] = cells[i];
      });
      return row;
    });
}

/** The first row whose column holds exactly this text, or null. A blank value never matches. */
function findRow_(tabName, column, value) {
  if (value === '' || value === null || value === undefined) return null;
  const matches = readRows_(tabName).filter(function (row) { return row[column] === value; });
  return matches.length ? matches[0] : null;
}

/**
 * Adds one row. appendRow is used because Google makes it atomic: the public and staff
 * projects both add History rows, and the script lock does not cover both.
 */
function addRow_(tabName, values) {
  withLock_(function () {
    const sheet = tab_(tabName);
    const headers = headers_(sheet);
    Object.keys(values).forEach(function (column) {
      columnNumber_(headers, tabName, column);
    });
    sheet.appendRow(headers.map(function (name) {
      return name ? toCell_(values[name]) : '';
    }));
  });
}

/**
 * Finds a row by ID and writes only the cells that changed.
 * Returns [{field, oldValue, newValue}] for History.
 */
function updateRow_(tabName, id, changes) {
  return withLock_(function () {
    const sheet = tab_(tabName);
    const headers = headers_(sheet);
    const rowNumber = findRowNumber_(sheet, headers, tabName, id);
    const current = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];

    const changed = Object.keys(changes).map(function (field) {
      const column = columnNumber_(headers, tabName, field);
      return { field: field, column: column, cell: toCell_(changes[field]),
        oldValue: current[column - 1], newValue: changes[field] };
    }).filter(function (change) {
      return toCell_(change.oldValue) !== change.cell;
    });

    changed.forEach(function (change) {
      sheet.getRange(rowNumber, change.column).setValue(change.cell);
    });
    return changed.map(function (change) {
      return { field: change.field, oldValue: change.oldValue, newValue: change.newValue };
    });
  });
}

/** Call this immediately before writing. Never keep a row number between requests. */
function findRowNumber_(sheet, headers, tabName, id) {
  const wanted = String(id === null || id === undefined ? '' : id);
  if (!wanted) throw new Error('An ID is required to find a row in ' + tabName + '.');
  const column = columnNumber_(headers, tabName, ID_COLUMNS[tabName]);
  const count = sheet.getLastRow() - 1;
  const matches = [];
  if (count > 0) {
    sheet.getRange(2, column, count, 1).getValues().forEach(function (cells, i) {
      if (String(cells[0]) === wanted) matches.push(i + 2);
    });
  }
  if (matches.length === 0) throw new Error('No row in ' + tabName + ' has the ID ' + wanted + '.');
  if (matches.length > 1) throw new Error('More than one row in ' + tabName + ' has the ID ' + wanted + '.');
  return matches[0];
}

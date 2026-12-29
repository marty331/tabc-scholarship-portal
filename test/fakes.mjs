// Small stand-ins for the Google services, so logic can be checked without a Google account.
// They copy the behavior the code relies on. They do not replace the acceptance tests in TEST.
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// What Sheets does with a value: an apostrophe marks text, = runs a formula, digits become a number.
function store(value) {
  if (typeof value !== 'string') return value;
  if (value.startsWith("'")) return value.slice(1);
  if (value.startsWith('=')) return '#FORMULA';
  return value !== '' && !isNaN(value) ? Number(value) : value;
}

export class FakeSheet {
  constructor(name) { Object.assign(this, { name, cells: [], maxColumns: 26, maxRows: 40, frozen: 0, writes: 0 }); }
  getName() { return this.name; }
  setName(name) { this.name = name; return this; }
  getLastRow() {
    for (let r = this.cells.length; r > 0; r--) if (this.cells[r - 1].some((c) => (c ?? '') !== '')) return r;
    return 0;
  }
  getLastColumn() {
    let last = 0;
    for (const row of this.cells) row.forEach((c, i) => { if ((c ?? '') !== '') last = Math.max(last, i + 1); });
    return last;
  }
  getMaxColumns() { return this.maxColumns; }
  insertColumnsAfter(_after, count) { this.maxColumns += count; }
  getFrozenRows() { return this.frozen; }
  setFrozenRows(n) { this.frozen = n; }
  appendRow(values) { this.cells[this.getLastRow()] = values.map(store); }
  deleteRows(row, count) { this.cells.splice(row - 1, count); }
  deleteRow(row) { this.deleteRows(row, 1); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_after, count) { this.maxRows += count; }
  getRange(row, column, rows = 1, columns = 1) {
    if (row < 1 || column < 1 || rows < 1 || columns < 1 || column + columns - 1 > this.maxColumns ||
        row + rows - 1 > Math.max(this.maxRows, this.cells.length)) {
      throw new Error('Range is outside the sheet');
    }
    const range = {
      getValues: () => Array.from({ length: rows }, (_, r) =>
        Array.from({ length: columns }, (_, c) => this.cells[row - 1 + r]?.[column - 1 + c] ?? '')),
      getValue: () => range.getValues()[0][0],
      setValues: (values) => values.forEach((line, r) => line.forEach((v, c) => {
        this.writes++;
        (this.cells[row - 1 + r] ??= [])[column - 1 + c] = store(v);
      })),
      setValue: (v) => range.setValues([[v]]),
    };
    return range;
  }
}

function central(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

function parseCentral(text) {
  const [y, mo, d, h, mi] = text.match(/\d+/g).map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  for (const offset of [5, 6]) {
    const date = new Date(asUtc + offset * 3600e3);
    if (central(date) === text) return date;
  }
  return new Date(asUtc + 6 * 3600e3);
}

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function loadProject(project, { properties = {}, active = '', effective = 'owner@club.example', reverse = false } = {}) {
  const state = {
    properties: {
      ENV: 'TEST', SHEET_ID: 'sheet', EMAIL_MODE: 'REDIRECT', TEST_INBOX: 'inbox@example.com',
      PUBLIC_URL: 'https://public.example/exec', STAFF_URL: 'https://staff.example/exec', ...properties,
    },
    active, effective, sheets: [new FakeSheet('Sheet1')], timeZone: 'America/New_York',
    mail: [], mailError: null, triggers: [], errors: [], locked: false,
  };
  const book = {
    getUrl: () => 'https://sheet.example/edit',
    getSheets: () => [...state.sheets],
    getSheetByName: (name) => state.sheets.find((s) => s.name === name) ?? null,
    insertSheet: (name, index) => { const s = new FakeSheet(name); state.sheets.splice(index, 0, s); return s; },
    getSpreadsheetTimeZone: () => state.timeZone,
    setSpreadsheetTimeZone: (zone) => { state.timeZone = zone; },
  };
  const readHtml = (file) => {
    for (const folder of [project, 'shared']) {
      try { return readFileSync(join(ROOT, folder, `${file}.html`), 'utf8'); } catch { /* try the next folder */ }
    }
    throw new Error(`No HTML file named ${file}`);
  };

  const context = vm.createContext({
    console: { log() {}, error: (m) => state.errors.push(m), warn() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => state.properties[k] ?? null }) },
    LockService: { getScriptLock: () => ({
      waitLock() { if (state.locked) throw new Error('Already locked'); state.locked = true; },
      releaseLock() { state.locked = false; },
    }) },
    SpreadsheetApp: { openById: () => book, flush() {} },
    Session: {
      getActiveUser: () => ({ getEmail: () => state.active }),
      getEffectiveUser: () => ({ getEmail: () => state.effective }),
    },
    Utilities: {
      getUuid: randomUUID,
      parseDate: parseCentral,
      formatDate: (date, _zone, format) => (format === 'yyyy-MM-dd HH:mm' ? central(date)
        : format === 'yyyy-MM-dd' ? central(date).slice(0, 10) : `deadline ${central(date)}`),
    },
    ScriptApp: {
      getProjectTriggers: () => state.triggers.map((name) => ({ getHandlerFunction: () => name })),
      newTrigger: (name) => {
        const builder = { create: () => state.triggers.push(name) };
        for (const step of ['timeBased', 'everyDays', 'atHour', 'inTimezone']) builder[step] = () => builder;
        return builder;
      },
    },
    MailApp: { sendEmail: (m) => { if (state.mailError) throw new Error(state.mailError); state.mail.push(m); } },
    HtmlService: {
      createHtmlOutputFromFile: (file) => ({ getContent: () => readHtml(file) }),
      createTemplateFromFile: (file) => {
        const template = {
          evaluate() {
            let code = 'let out = "";';
            for (const part of readHtml(file).split(/(<\?[\s\S]*?\?>)/)) {
              if (part.startsWith('<?!=')) code += `out += (${part.slice(4, -2)});`;
              else if (part.startsWith('<?=')) code += `out += esc_(${part.slice(3, -2)});`;
              else if (part.startsWith('<?')) code += part.slice(2, -2);
              else code += `out += ${JSON.stringify(part)};`;
            }
            const run = vm.runInContext(`(function (data, isTest, esc_) { ${code} return out; })`, context);
            const page = { html: run(template.data, template.isTest, escapeHtml), meta: {} };
            page.getContent = () => page.html;
            page.setTitle = (t) => { page.title = t; return page; };
            page.addMetaTag = (k, v) => { page.meta[k] = v; return page; };
            return page;
          },
        };
        return template;
      },
    },
  });
  // Google runs both folders' files as one alphabetical list, so Admin.js runs before Validate.js.
  const files = ['shared', project].flatMap((folder) => readdirSync(join(ROOT, folder))
    .filter((f) => f.endsWith('.js')).map((file) => ({ folder, file })))
    .sort((a, b) => a.file.localeCompare(b.file));
  if (reverse) files.reverse();
  for (const { folder, file } of files) {
    vm.runInContext(readFileSync(join(ROOT, folder, file), 'utf8'), context, { filename: `${folder}/${file}` });
  }
  return { app: context, state, sheet: (name) => state.sheets.find((s) => s.name === name) };
}

/** A staff project with the Sheet set up and one admin listed. */
export function readyStaff(options = {}) {
  const loaded = loadProject('staff', { active: 'owner@club.example', ...options });
  loaded.app.setupSheet();
  loaded.app.addRow_('People', { personId: 'A1', role: 'ADMIN', name: 'Admin', email: 'Admin@Club.example', active: true });
  return loaded;
}

/** A public project reading the same Sheet as a staff project. */
export function publicWith(staff) {
  const loaded = loadProject('public');
  loaded.state.sheets = staff.state.sheets;
  return loaded;
}

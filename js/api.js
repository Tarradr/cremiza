/*
  api.js — "السيرفر" بقى جوه المتصفح.

  نفس المسارات اللي كانت بتروح لبايثون (GET /sales, POST /purchases ...)
  بقت بتتنفذ هنا، على بيانات محفوظة في المتصفح نفسه (localStorage).
  وبنفس القواعد بالظبط: الباتشات والـ FIFO وتكلفة الكيلو وحد الائتمان
  وحركة الفلوس — عشان الأرقام تطلع زي نسخة الكمبيوتر بالحرف.

  مفيش شبكة ومفيش سيرفر: الشاشات بتنادي API.get('/items') وهي مش عارفة
  إن الرد جاي من هنا مش من بايثون.
*/

const LEGACY_KEY = 'cremiza_web_v1';
const DB_PREFIX = 'cremiza_web_v1::';
const INDEX_KEY = 'cremiza_companies_v1';
const USERS_KEY = 'cremiza_users_v1';
const EPS = 0.000001;
const METHODS = ['نقدي', 'إنستا باي', 'محفظة إلكترونية'];

const DEFAULT_UNITS = [
  'كجم', 'جم', 'لتر', 'مل', 'قطعة', 'علبة', 'كرتونة', 'شيكارة',
  'بانت', 'دستة', 'متر', 'متر مربع', 'طن', 'عبوة', 'باكيت', 'حزمة',
];

// ============================================================
// أدوات صغيرة
// ============================================================
function fail(message) {
  throw new Error(message);
}

function r2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function r3(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
}

function r4(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

function toNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function nextId(rows) {
  let max = 0;
  for (const row of rows) {
    if (Number(row.id) > max) max = Number(row.id);
  }
  return max + 1;
}

// ============================================================
// الشركات: كل شركة ليها مخزن بيانات لوحده جوه نفس المتصفح
// ============================================================
function readIndex() {
  let index = null;
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (raw) index = JSON.parse(raw);
  } catch (error) {
    index = null;
  }
  if (!index || !Array.isArray(index.companies) || !index.companies.length) {
    index = {
      companies: [{ id: 'c1', name: 'كريميزا', currency: 'ج.م', created_at: stamp() }],
      active: 'c1',
    };
    try {
      const legacy = window.localStorage.getItem(LEGACY_KEY);
      if (legacy && !window.localStorage.getItem(DB_PREFIX + 'c1')) {
        window.localStorage.setItem(DB_PREFIX + 'c1', legacy);
      }
    } catch (error) { /* مفيش ترحيل */ }
    writeIndex(index);
  }
  return index;
}

function writeIndex(index) {
  window.localStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

function activeCompany() {
  const index = readIndex();
  return index.companies.find(row => row.id === index.active) || index.companies[0];
}

function storageKey() {
  return DB_PREFIX + activeCompany().id;
}

function companyJson() {
  const index = readIndex();
  return {
    companies: index.companies.map(row => ({ id: row.id, name: row.name, currency: row.currency })),
    active: index.active,
  };
}

function createCompany(name, currency) {
  const clean = String(name || '').trim();
  if (!clean) fail('اسم الشركة مطلوب');
  const index = readIndex();
  const id = 'c' + (index.companies.length + 1) + '-' + String(Date.now()).slice(-4);
  index.companies.push({
    id: id,
    name: clean,
    currency: String(currency || 'ج.م').trim() || 'ج.م',
    created_at: stamp(),
  });
  index.active = id;
  writeIndex(index);
  DB = null;
  const fresh = load();
  fresh.settings.company_name = clean;
  fresh.settings.currency = String(currency || 'ج.م').trim() || 'ج.م';
  save();
  return { company: index.companies[index.companies.length - 1], companies: companyJson() };
}

function switchCompany(id) {
  const index = readIndex();
  const target = index.companies.find(row => row.id === String(id));
  if (!target) fail('مفيش شركة بالرقم ده');
  index.active = target.id;
  writeIndex(index);
  DB = null;
  return { company: { id: target.id, name: target.name, currency: target.currency } };
}

function updateCompany(id, name, currency) {
  const index = readIndex();
  const target = index.companies.find(row => row.id === String(id));
  if (!target) fail('مفيش شركة بالرقم ده');
  if (String(name || '').trim()) target.name = String(name).trim();
  if (String(currency || '').trim()) target.currency = String(currency).trim();
  writeIndex(index);
  if (target.id === index.active) {
    const db = load();
    db.settings.company_name = target.name;
    db.settings.currency = target.currency;
    save();
  }
  return { company: { id: target.id, name: target.name, currency: target.currency } };
}

// ============================================================
// المستخدمون: قفل بكود + اسم اللي بيسجّل الحركة (على الجهاز ده بس)
// ============================================================
function hashPin(pin) {
  const text = 'cremiza::' + String(pin || '');
  let hash = 5381;
  for (let index = 0; index < text.length; index++) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) & 0xffffffff;
  }
  return String(hash >>> 0);
}

function readUsers() {
  let state = null;
  try {
    const raw = window.localStorage.getItem(USERS_KEY);
    if (raw) state = JSON.parse(raw);
  } catch (error) {
    state = null;
  }
  if (!state || typeof state !== 'object') state = { pin: '', names: [], current: '' };
  if (!Array.isArray(state.names)) state.names = [];
  return state;
}

function writeUsers(state) {
  window.localStorage.setItem(USERS_KEY, JSON.stringify(state));
}

function currentUser() {
  return readUsers().current || '';
}

function usersJson() {
  const state = readUsers();
  return { pin_set: !!state.pin, names: state.names, current: state.current };
}

// ============================================================
// قاعدة البيانات: كائن واحد محفوظ في المتصفح
// ============================================================
function blank() {
  return {
    version: 1,
    items: [],
    customers: [],
    suppliers: [],
    reps: [],
    purchases: [],
    purchase_lines: [],
    batches: [],
    sales: [],
    sale_lines: [],
    batch_uses: [],
    collections: [],
    supplier_payments: [],
    expenses: [],
    operating_costs: [],
    damages: [],
    sale_returns: [],
    sale_return_lines: [],
    purchase_returns: [],
    purchase_return_lines: [],
    quotations: [],
    quotation_lines: [],
    purchase_orders: [],
    purchase_order_lines: [],
    supplier_quotes: [],
    transfers: [],
    payment_accounts: METHODS.map(method => ({ method: method, opening_balance: 0 })),
    locations: [{ id: 1, name: 'المخزن الرئيسي', active: 1, created_at: stamp() }],
    stock_transfers: [],
    stock_counts: [],
    stock_count_lines: [],
    attachments: [],
    units: DEFAULT_UNITS.map((name, index) => ({ name: name, position: index, active: 1 })),
    settings: {
      company_name: 'كريميزا',
      start_date: '2026-12-01',
      partner_name: '',
      partner_percent: '20',
      require_login: '0',
      currency: 'ج.م',
      logo: '',
    },
  };
}

let DB = null;

function load() {
  if (DB) return DB;
  let stored = null;
  try {
    stored = window.localStorage.getItem(storageKey());
  } catch (error) {
    stored = null;
  }
  if (stored) {
    try {
      DB = JSON.parse(stored);
    } catch (error) {
      DB = null;
    }
  }
  if (!DB) {
    DB = blank();
    save();
  }
  // أي جدول جديد في نسخة أحدث: بنضيفه فاضي بدل ما الكود يقع
  const fresh = blank();
  for (const key in fresh) {
    if (!(key in DB)) DB[key] = fresh[key];
  }
  return DB;
}

function save() {
  try {
    window.localStorage.setItem(storageKey(), JSON.stringify(DB));
  } catch (error) {
    fail('مساحة التخزين في المتصفح مليت. نزّل نسخة احتياطية من شاشة «النسخة الاحتياطية» الأول.');
  }
}

const DOC_TABLES = ['sales', 'purchases', 'collections', 'supplier_payments', 'expenses',
  'damages', 'sale_returns', 'purchase_returns', 'transfers', 'stock_counts',
  'stock_transfers', 'quotations', 'purchase_orders'];

function insert(table, row) {
  const db = load();
  if (DOC_TABLES.indexOf(table) !== -1 && row.created_by === undefined) {
    row.created_by = currentUser() || null;
  }
  row.id = nextId(db[table]);
  db[table].push(row);
  return row;
}

// ============================================================
// الأصناف
// ============================================================
function getItem(codeOrId) {
  const db = load();
  const key = String(codeOrId === null || codeOrId === undefined ? '' : codeOrId).trim();
  const byId = /^\d+$/.test(key)
    ? db.items.find(item => item.id === Number(key))
    : null;
  const item = byId || db.items.find(row => row.code === key.toUpperCase());
  if (!item) fail('مفيش صنف بالكود «' + codeOrId + '»');
  return item;
}

function listItems() {
  const db = load();
  return db.items.slice().sort((a, b) => a.code.localeCompare(b.code));
}

function unitExists(name) {
  const db = load();
  const unit = db.units.find(row => row.name === String(name || '').trim());
  if (!unit) fail('الوحدة «' + name + '» مش موجودة. ضيفها من الإعدادات الأول.');
  return unit;
}

function factorFor(item, unitName) {
  const wanted = String(unitName || '').trim();
  const base = String(item.unit || '').trim();
  if (!wanted || wanted === base) return 1;
  const pack = String(item.pack_unit || '').trim();
  if (pack && wanted === pack) return toNum(item.pack_factor) || 1;
  fail('الصنف «' + item.code + '» وحدته ' + base +
    (pack ? ' أو ' + pack : '') + ' — مفيش وحدة اسمها «' + wanted + '» عليه');
  return 1;
}

// استيراد أصناف من ملف JSON: بيضيف الجديد بس، ومبيلمسش أي صنف موجود
function importItems(body) {
  const db = load();
  const rows = Array.isArray(body)
    ? body
    : (body && Array.isArray(body.items) ? body.items : []);

  if (!rows.length) fail('الملف مفيهوش أي أصناف');

  const unitNames = db.units.map(row => row.name);
  const existingCodes = {};
  const existingNames = {};
  for (const item of db.items) {
    existingCodes[String(item.code || '').toUpperCase()] = true;
    existingNames[String(item.name || '').trim()] = true;
  }

  const added = [];
  const skipped = [];

  for (const row of rows) {
    const name = String((row && row.name) || '').trim();
    let code = String((row && row.code) || '').trim().toUpperCase();

    if (!name) {
      skipped.push({ code: code, name: '', reason: 'من غير اسم' });
      continue;
    }

    if (code && existingCodes[code]) {
      skipped.push({ code: code, name: name, reason: 'الكود موجود بالفعل' });
      continue;
    }

    if (existingNames[name]) {
      skipped.push({ code: code, name: name, reason: 'الاسم موجود بالفعل' });
      continue;
    }

    const unit = String((row && row.unit) || 'كجم').trim() || 'كجم';
    if (unitNames.indexOf(unit) === -1) {
      skipped.push({ code: code, name: name, reason: 'الوحدة «' + unit + '» مش معروفة' });
      continue;
    }

    if (!code) {
      code = nextPersonCode('items', 'IM');
    }

    // الوحدة الكبيرة (شيكارة/كرتونة): اختيارية، ولو موجودة لازم تكون مختلفة عن وحدة المخزن
    const packUnit = String((row && row.pack_unit) || '').trim() || null;
    let packFactor = 1;
    if (packUnit) {
      if (packUnit === unit) {
        skipped.push({ code: code, name: name, reason: 'الوحدة الكبيرة زي وحدة المخزن' });
        continue;
      }
      if (unitNames.indexOf(packUnit) === -1) {
        skipped.push({ code: code, name: name, reason: 'الوحدة الكبيرة «' + packUnit + '» مش معروفة' });
        continue;
      }
      packFactor = toNum(row && row.pack_factor);
      if (packFactor <= 0) {
        skipped.push({ code: code, name: name, reason: 'عدد الوحدات في الكبيرة لازم يكون أكبر من صفر' });
        continue;
      }
    }

    const salePrice = row && row.sale_price !== null && row.sale_price !== undefined && row.sale_price !== ''
      ? toNum(row.sale_price)
      : null;

    insert('items', {
      code: code,
      name: name,
      unit: unit,
      pack_unit: packUnit,
      pack_factor: packUnit ? packFactor : 1,
      sale_price: salePrice,
      reorder_level: toNum(row && row.reorder_level),
      active: 1,
      created_at: stamp(),
    });

    existingCodes[code] = true;
    existingNames[name] = true;
    added.push({ code: code, name: name, unit: unit, pack_unit: packUnit, pack_factor: packUnit ? packFactor : 1 });
  }

  if (added.length) save();

  return {
    added_count: added.length,
    skipped_count: skipped.length,
    added: added,
    skipped: skipped,
  };
}

function addItem(body) {
  const db = load();
  const code = String(body.code || '').trim().toUpperCase();
  const name = String(body.name || '').trim();
  if (!code) fail('كود الصنف مطلوب');
  if (!name) fail('اسم الصنف مطلوب');
  if (db.items.some(item => item.code === code)) fail('كود الصنف «' + code + '» مستخدم بالفعل');

  const unit = String(body.unit || 'كجم').trim() || 'كجم';
  unitExists(unit);
  const packUnit = String(body.pack_unit || '').trim() || null;
  let packFactor = 1;
  if (packUnit) {
    if (packUnit === unit) fail('الوحدة الكبيرة لازم تكون مختلفة عن وحدة المخزن');
    unitExists(packUnit);
    packFactor = toNum(body.pack_factor);
    if (packFactor <= 0) fail('عدد الوحدات في الكبيرة لازم يكون أكبر من صفر');
  }

  insert('items', {
    code: code,
    name: name,
    unit: unit,
    pack_unit: packUnit,
    pack_factor: packUnit ? packFactor : 1,
    sale_price: body.sale_price === null || body.sale_price === undefined || body.sale_price === ''
      ? null : toNum(body.sale_price),
    reorder_level: toNum(body.reorder_level),
    active: 1,
    created_at: stamp(),
  });
  save();
  return getItem(code);
}

function updateItem(code, changes) {
  const item = getItem(code);
  const allowed = ['name', 'unit', 'pack_unit', 'pack_factor', 'sale_price', 'reorder_level'];
  let touched = false;
  for (const key of allowed) {
    if (key in changes && changes[key] !== null && changes[key] !== undefined) {
      item[key] = changes[key];
      touched = true;
    }
  }
  if (!touched) fail('مفيش أي حاجة تتعدل');
  if (changes.unit) unitExists(changes.unit);
  if (changes.pack_unit) unitExists(changes.pack_unit);
  save();
  return getItem(item.code);
}

// ============================================================
// العملاء والموردين
// ============================================================
function nextPersonCode(table, prefix) {
  const db = load();
  const numbers = [];
  for (const row of db[table]) {
    const parts = String(row.code || '').split('-');
    if (parts.length === 2 && /^\d+$/.test(parts[1])) numbers.push(Number(parts[1]));
  }
  const next = numbers.length ? Math.max.apply(null, numbers) + 1 : 1;
  return prefix + '-' + String(next).padStart(2, '0');
}

function getCustomer(codeOrId) {
  const db = load();
  const key = String(codeOrId === null || codeOrId === undefined ? '' : codeOrId).trim();
  const person = /^\d+$/.test(key)
    ? db.customers.find(row => row.id === Number(key))
    : db.customers.find(row => row.code === key.toUpperCase());
  if (!person) fail('مفيش عميل بالكود «' + codeOrId + '»');
  return person;
}

function getSupplier(codeOrId) {
  const db = load();
  const key = String(codeOrId === null || codeOrId === undefined ? '' : codeOrId).trim();
  const person = /^\d+$/.test(key)
    ? db.suppliers.find(row => row.id === Number(key))
    : db.suppliers.find(row => row.code === key.toUpperCase());
  if (!person) fail('مفيش مورد بالكود «' + codeOrId + '»');
  return person;
}

function listCustomers() {
  return load().customers.slice().sort((a, b) => a.code.localeCompare(b.code));
}

function listSuppliers() {
  return load().suppliers.slice().sort((a, b) => a.code.localeCompare(b.code));
}

function addCustomer(body) {
  const db = load();
  const name = String(body.name || '').trim();
  if (!name) fail('اسم العميل مطلوب');
  const code = String(body.code || '').trim().toUpperCase() || nextPersonCode('customers', 'C');
  if (db.customers.some(row => row.code === code)) fail('كود العميل «' + code + '» مستخدم بالفعل');
  insert('customers', {
    code: code,
    name: name,
    phone: body.phone || null,
    address: body.address || null,
    opening_balance: toNum(body.opening_balance),
    credit_limit: body.credit_limit === null || body.credit_limit === undefined || body.credit_limit === ''
      ? null : toNum(body.credit_limit),
    active: 1,
    created_at: stamp(),
  });
  save();
  return getCustomer(code);
}

function addSupplier(body) {
  const db = load();
  const name = String(body.name || '').trim();
  if (!name) fail('اسم المورد مطلوب');
  const code = String(body.code || '').trim().toUpperCase() || nextPersonCode('suppliers', 'S');
  if (db.suppliers.some(row => row.code === code)) fail('كود المورد «' + code + '» مستخدم بالفعل');
  insert('suppliers', {
    code: code,
    name: name,
    phone: body.phone || null,
    address: body.address || null,
    opening_balance: toNum(body.opening_balance),
    active: 1,
    created_at: stamp(),
  });
  save();
  return getSupplier(code);
}

// ============================================================
// حركة الفلوس (نفس الـ view اللي في schema.sql)
// ============================================================
function moneyMovements() {
  const db = load();
  const rows = [];
  const customerName = id => (db.customers.find(c => c.id === id) || {}).name || '';
  const supplierName = id => (db.suppliers.find(s => s.id === id) || {}).name || '';

  for (const sale of db.sales) {
    if (toNum(sale.paid_amount) > 0) {
      rows.push({ date: sale.date, method: sale.method, money_in: toNum(sale.paid_amount),
        money_out: 0, details: 'فاتورة بيع ' + sale.number });
    }
  }
  for (const row of db.collections) {
    rows.push({ date: row.date, method: row.method, money_in: toNum(row.amount),
      money_out: 0, details: 'تحصيل — ' + customerName(row.customer_id) });
  }
  for (const row of db.transfers) {
    rows.push({ date: row.date, method: row.from_method, money_in: 0,
      money_out: toNum(row.amount), details: 'تحويل إلى ' + row.to_method });
    rows.push({ date: row.date, method: row.to_method, money_in: toNum(row.amount),
      money_out: 0, details: 'تحويل من ' + row.from_method });
  }
  for (const row of db.purchases) {
    if (toNum(row.paid_amount) > 0) {
      rows.push({ date: row.date, method: row.method, money_in: 0,
        money_out: toNum(row.paid_amount), details: 'فاتورة شراء ' + row.number });
    }
  }
  for (const row of db.supplier_payments) {
    rows.push({ date: row.date, method: row.method, money_in: 0,
      money_out: toNum(row.amount), details: 'سداد — ' + supplierName(row.supplier_id) });
  }
  for (const row of db.expenses) {
    rows.push({ date: row.date, method: row.method, money_in: 0,
      money_out: toNum(row.amount), details: 'مصروف — ' + row.category });
  }
  for (const row of db.operating_costs) {
    rows.push({ date: row.date, method: row.method, money_in: 0,
      money_out: toNum(row.total), details: 'تكلفة تشغيل ' + row.month });
  }
  for (const row of db.sale_returns) {
    if (toNum(row.refund_amount) > 0) {
      rows.push({ date: row.date, method: row.method, money_in: 0,
        money_out: toNum(row.refund_amount), details: 'مرتجع بيع ' + row.number });
    }
  }
  for (const row of db.purchase_returns) {
    if (toNum(row.received_amount) > 0) {
      rows.push({ date: row.date, method: row.method, money_in: toNum(row.received_amount),
        money_out: 0, details: 'مرتجع شراء ' + row.number });
    }
  }

  rows.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.details < b.details ? -1 : (a.details > b.details ? 1 : 0);
  });
  return rows;
}

function moneyBalances(until) {
  const db = load();
  const rows = moneyMovements();
  return db.payment_accounts.map(account => {
    let moneyIn = 0;
    let moneyOut = 0;
    for (const row of rows) {
      if (row.method !== account.method) continue;
      if (until && row.date > until) continue;
      moneyIn += toNum(row.money_in);
      moneyOut += toNum(row.money_out);
    }
    return {
      method: account.method,
      opening: r2(account.opening_balance),
      money_in: r2(moneyIn),
      money_out: r2(moneyOut),
      balance: r2(toNum(account.opening_balance) + moneyIn - moneyOut),
    };
  });
}

function checkMethod(method) {
  const value = String(method || 'نقدي');
  if (METHODS.indexOf(value) === -1) {
    fail('طريقة الدفع «' + value + '» مش معروفة. المسموح: ' + METHODS.join(' / '));
  }
  return value;
}

// ============================================================
// المشتريات — فاتورة الشراء والباتشات
// ============================================================
function purchaseNumber(date) {
  const year = String(date || '').slice(0, 4);
  const count = load().purchases.filter(row => String(row.number).indexOf('P-' + year + '-') === 0).length;
  return 'P-' + year + '-' + String(count + 1).padStart(4, '0');
}

function batchNumber(date, supplierCode, itemCode) {
  const year = String(date || '').slice(0, 4);
  const prefix = year + '-' + supplierCode + '-' + itemCode;
  const count = load().batches.filter(row => String(row.batch_no).indexOf(prefix + '-') === 0).length;
  return prefix + '-' + (count + 1);
}

function createPurchase(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ الفاتورة مطلوب (زي 2026-12-13)');

  const supplier = getSupplier(body.supplier || '');
  const method = checkMethod(body.method || 'نقدي');

  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) fail('الفاتورة مفيهاش أي بند');

  const prepared = [];
  let goodsTotal = 0;
  let totalQty = 0;

  for (const line of lines) {
    const item = getItem(line.item || '');
    const qty = toNum(line.qty);
    const unitPrice = toNum(line.unit_price);
    if (qty <= 0) fail('كمية البند «' + item.code + '» لازم تكون أكبر من صفر');
    if (unitPrice <= 0) fail('سعر البند «' + item.code + '» لازم يكون أكبر من صفر');

    const unitName = String(line.unit || item.unit || '').trim();
    const factor = factorFor(item, unitName);
    const baseQty = qty * factor;
    const basePrice = factor ? unitPrice / factor : unitPrice;

    prepared.push({
      item: item,
      qty: baseQty,
      unit_price: basePrice,
      unit: unitName,
      factor: factor,
      line_qty: qty,
      line_price: unitPrice,
      sacks: line.sacks === null || line.sacks === undefined || line.sacks === '' ? null : toNum(line.sacks),
      expiry: line.expiry || null,
    });
    goodsTotal += qty * unitPrice;
    totalQty += baseQty;
  }

  const shipping = toNum(body.shipping);
  const packaging = toNum(body.packaging);
  const otherCosts = toNum(body.other_costs);
  const extras = shipping + packaging + otherCosts;
  const extraPerKg = totalQty ? extras / totalQty : 0;
  const total = r2(goodsTotal + extras);

  const paid = toNum(body.paid_amount);
  if (paid < 0) fail('المدفوع مش ممكن يكون بالسالب');
  if (paid > total + 0.009) {
    fail('المدفوع (' + paid.toFixed(2) + ') أكبر من إجمالي الفاتورة (' + total.toFixed(2) + ')');
  }

  const number = String(body.number || '').trim() || purchaseNumber(date);

  const purchase = insert('purchases', {
    number: number,
    date: date,
    supplier_id: supplier.id,
    paid_amount: paid,
    method: method,
    shipping: shipping,
    packaging: packaging,
    other_costs: otherCosts,
    total: total,
    notes: body.notes || null,
    created_at: stamp(),
  });

  for (const line of prepared) {
    const item = line.item;
    const unitCost = line.unit_price + extraPerKg;
    const batchNo = batchNumber(date, supplier.code, item.code);

    const purchaseLine = insert('purchase_lines', {
      purchase_id: purchase.id,
      item_id: item.id,
      sacks: line.sacks,
      qty: line.qty,
      unit: line.unit,
      factor: line.factor,
      unit_price: line.unit_price,
      batch_no: batchNo,
      expiry: line.expiry,
    });

    insert('batches', {
      purchase_line_id: purchaseLine.id,
      item_id: item.id,
      batch_no: batchNo,
      date: date,
      qty_in: line.qty,
      qty_remaining: line.qty,
      unit_cost: r4(unitCost),
      location_id: 1,
    });
  }

  save();
  return getPurchase(purchase.id);
}

function getPurchase(purchaseId) {
  const db = load();
  const purchase = db.purchases.find(row => row.id === Number(purchaseId));
  if (!purchase) fail('مفيش فاتورة شراء بالرقم ' + purchaseId);
  const supplier = db.suppliers.find(row => row.id === purchase.supplier_id) || {};

  const result = Object.assign({}, purchase, {
    supplier_code: supplier.code || '',
    supplier_name: supplier.name || '',
  });

  result.lines = db.purchase_lines
    .filter(line => line.purchase_id === purchase.id)
    .map(line => {
      const item = db.items.find(row => row.id === line.item_id) || {};
      const batch = db.batches.find(row => row.purchase_line_id === line.id) || {};
      return Object.assign({}, line, {
        item_code: item.code || '',
        item_name: item.name || '',
        item_unit: item.unit || '',
        unit_cost: batch.unit_cost,
        qty_remaining: batch.qty_remaining,
      });
    });

  result.remaining = r2(toNum(purchase.total) - toNum(purchase.paid_amount));
  return result;
}

function listPurchases(start, end) {
  const db = load();
  return db.purchases
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)))
    .map(row => {
      const supplier = db.suppliers.find(s => s.id === row.supplier_id) || {};
      return Object.assign({}, row, {
        supplier_code: supplier.code || '',
        supplier_name: supplier.name || '',
      });
    });
}

// ============================================================
// البيع — FIFO بالباتشات
// ============================================================
function saleNumber(date) {
  const year = String(date || '').slice(0, 4);
  const count = load().sales.filter(row => String(row.number).indexOf('S-' + year + '-') === 0).length;
  return 'S-' + year + '-' + String(count + 1).padStart(4, '0');
}

function consume(itemId, qty, saleLineId) {
  const db = load();
  const batches = db.batches
    .filter(batch => batch.item_id === itemId && batch.qty_remaining > EPS)
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)));

  const available = batches.reduce((sum, batch) => sum + toNum(batch.qty_remaining), 0);
  if (available + EPS < qty) {
    const item = db.items.find(row => row.id === itemId) || {};
    fail('الكمية مش كفاية في «' + item.code + ' — ' + item.name + '»: متاح ' +
      available.toFixed(3) + ' والمطلوب ' + qty.toFixed(3));
  }

  let cost = 0;
  let remaining = qty;
  for (const batch of batches) {
    if (remaining <= EPS) break;
    const take = Math.min(remaining, toNum(batch.qty_remaining));
    batch.qty_remaining = toNum(batch.qty_remaining) - take;
    insert('batch_uses', {
      sale_line_id: saleLineId,
      batch_id: batch.id,
      qty: take,
      unit_cost: toNum(batch.unit_cost),
    });
    cost += take * toNum(batch.unit_cost);
    remaining -= take;
  }
  return cost;
}

function customerBalance(customerId, until) {
  const db = load();
  const customer = db.customers.find(row => row.id === customerId);
  if (!customer) return 0;
  let balance = toNum(customer.opening_balance);
  for (const sale of db.sales) {
    if (sale.customer_id !== customerId) continue;
    if (until && sale.date > until) continue;
    balance += toNum(sale.total) - toNum(sale.paid_amount);
  }
  for (const row of db.collections) {
    if (row.customer_id !== customerId) continue;
    if (until && row.date > until) continue;
    balance -= toNum(row.amount);
  }
  for (const row of db.sale_returns) {
    if (row.customer_id !== customerId) continue;
    if (until && row.date > until) continue;
    balance -= toNum(row.total) - toNum(row.refund_amount);
  }
  return r2(balance);
}

function supplierBalance(supplierId, until) {
  const db = load();
  const supplier = db.suppliers.find(row => row.id === supplierId);
  if (!supplier) return 0;
  let balance = toNum(supplier.opening_balance);
  for (const purchase of db.purchases) {
    if (purchase.supplier_id !== supplierId) continue;
    if (until && purchase.date > until) continue;
    balance += toNum(purchase.total) - toNum(purchase.paid_amount);
  }
  for (const row of db.supplier_payments) {
    if (row.supplier_id !== supplierId) continue;
    if (until && row.date > until) continue;
    balance -= toNum(row.amount);
  }
  for (const row of db.purchase_returns) {
    if (row.supplier_id !== supplierId) continue;
    if (until && row.date > until) continue;
    balance -= toNum(row.total) - toNum(row.received_amount);
  }
  return r2(balance);
}

function createSale(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ الفاتورة مطلوب (زي 2026-12-13)');

  const customer = getCustomer(body.customer || '');
  const method = checkMethod(body.method || 'نقدي');

  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) fail('الفاتورة مفيهاش أي بند');

  const prepared = [];
  let goodsTotal = 0;

  for (const line of lines) {
    const item = getItem(line.item || '');
    const qty = toNum(line.qty);
    const unitPrice = toNum(line.unit_price);
    if (qty <= 0) fail('كمية البند «' + item.code + '» لازم تكون أكبر من صفر');
    if (unitPrice <= 0) fail('سعر البند «' + item.code + '» لازم يكون أكبر من صفر');

    const unitName = String(line.unit || item.unit || '').trim();
    const factor = factorFor(item, unitName);
    prepared.push({
      item: item,
      qty: qty,
      unit_price: unitPrice,
      unit: unitName,
      factor: factor,
      base_qty: qty * factor,
    });
    goodsTotal += qty * unitPrice;
  }

  const discount = toNum(body.discount);
  const shipping = toNum(body.shipping);
  if (discount < 0 || shipping < 0) fail('الخصم والنقل مش ممكن يكونوا بالسالب');

  const total = r2(goodsTotal - discount + shipping);
  if (total < 0) fail('الخصم أكبر من إجمالي الفاتورة');

  const paid = toNum(body.paid_amount);
  if (paid < 0) fail('المدفوع مش ممكن يكون بالسالب');
  if (paid > total + 0.009) {
    fail('المدفوع (' + paid.toFixed(2) + ') أكبر من إجمالي الفاتورة (' + total.toFixed(2) + ')');
  }

  const rep = body.rep ? db.reps.find(row => row.code === body.rep || row.id === Number(body.rep)) : null;

  const creditLimit = toNum(customer.credit_limit);
  const unpaid = r2(total - paid);
  if (creditLimit > 0 && unpaid > 0) {
    const current = customerBalance(customer.id);
    if (current + unpaid > creditLimit + 0.009) {
      fail('حد الائتمان لـ «' + customer.name + '» ' + creditLimit.toFixed(2) + ' ج.م، وعليه دلوقتي ' +
        current.toFixed(2) + '. الباقي من الفاتورة ' + unpaid.toFixed(2) +
        ' هيكسر الحد — خليه يدفع أكتر أو عدّل الحد.');
    }
  }

  // كل الفاتورة بتتسجل مع بعض: لو أي بند كميته مش كفاية، بنرجّع كل حاجة زي ما كانت
  const snapshot = JSON.stringify(db.batches);
  const salesBefore = db.sales.length;
  const linesBefore = db.sale_lines.length;
  const usesBefore = db.batch_uses.length;

  const number = String(body.number || '').trim() || saleNumber(date);

  try {
    const sale = insert('sales', {
      number: number,
      date: date,
      customer_id: customer.id,
      paid_amount: paid,
      method: method,
      discount: discount,
      shipping: shipping,
      total: total,
      total_cost: 0,
      notes: body.notes || null,
      rep_id: rep ? rep.id : null,
      created_at: stamp(),
    });

    let totalCost = 0;
    for (const line of prepared) {
      const item = line.item;
      const saleLine = insert('sale_lines', {
        sale_id: sale.id,
        item_id: item.id,
        qty: line.qty,
        unit: line.unit,
        factor: line.factor,
        unit_price: line.unit_price,
        cost: 0,
      });
      const cost = consume(item.id, line.base_qty, saleLine.id);
      saleLine.cost = r4(cost);
      totalCost += cost;
    }
    sale.total_cost = r4(totalCost);
    save();
    return getSale(sale.id);
  } catch (error) {
    // رجّع كل حاجة زي ما كانت
    db.batches = JSON.parse(snapshot);
    db.sales.length = salesBefore;
    db.sale_lines.length = linesBefore;
    db.batch_uses.length = usesBefore;
    save();
    throw error;
  }
}

function getSale(saleId) {
  const db = load();
  const sale = db.sales.find(row => row.id === Number(saleId));
  if (!sale) fail('مفيش فاتورة بيع بالرقم ' + saleId);
  const customer = db.customers.find(row => row.id === sale.customer_id) || {};
  const rep = db.reps.find(row => row.id === sale.rep_id) || {};

  const result = Object.assign({}, sale, {
    customer_code: customer.code || '',
    customer_name: customer.name || '',
    rep_code: rep.code || null,
    rep_name: rep.name || null,
  });

  result.lines = db.sale_lines
    .filter(line => line.sale_id === sale.id)
    .map(line => {
      const item = db.items.find(row => row.id === line.item_id) || {};
      const entry = Object.assign({}, line, {
        item_code: item.code || '',
        item_name: item.name || '',
        item_unit: line.unit || item.unit || '',
        base_unit: item.unit || '',
      });
      entry.batches = db.batch_uses
        .filter(use => use.sale_line_id === line.id)
        .map(use => {
          const batch = db.batches.find(row => row.id === use.batch_id) || {};
          return { qty: use.qty, unit_cost: use.unit_cost, batch_no: batch.batch_no || '', date: batch.date || '' };
        })
        .sort((a, b) => (a.date === b.date ? 0 : (a.date < b.date ? -1 : 1)));
      return entry;
    });

  result.profit = r2(toNum(sale.total) - toNum(sale.total_cost));
  result.remaining = r2(toNum(sale.total) - toNum(sale.paid_amount));
  return result;
}

function listSales(start, end) {
  const db = load();
  return db.sales
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)))
    .map(row => {
      const customer = db.customers.find(c => c.id === row.customer_id) || {};
      const rep = db.reps.find(r => r.id === row.rep_id) || {};
      return Object.assign({}, row, {
        customer_code: customer.code || '',
        customer_name: customer.name || '',
        rep_name: rep.name || null,
      });
    });
}

// ============================================================
// المخزن
// ============================================================
function stockRows() {
  const db = load();
  return db.items
    .filter(item => item.active !== 0)
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(item => {
      const batches = db.batches.filter(batch => batch.item_id === item.id);
      const qty = r3(batches.reduce((sum, batch) => sum + toNum(batch.qty_remaining), 0));
      const open = batches.filter(batch => toNum(batch.qty_remaining) > 0).length;
      return {
        code: item.code,
        name: item.name,
        unit: item.unit,
        reorder_level: toNum(item.reorder_level),
        qty: qty,
        open_batches: open,
        needs_reorder: qty <= toNum(item.reorder_level) + EPS,
      };
    });
}

function stockBatches(itemCode) {
  const db = load();
  let list = db.batches.filter(batch => toNum(batch.qty_remaining) > EPS);
  if (itemCode) {
    const item = getItem(itemCode);
    list = list.filter(batch => batch.item_id === item.id);
  }
  return list
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)))
    .map(batch => {
      const item = db.items.find(row => row.id === batch.item_id) || {};
      return {
        batch_no: batch.batch_no,
        date: batch.date,
        item_code: item.code || '',
        item_name: item.name || '',
        qty_in: r3(batch.qty_in),
        qty_remaining: r3(batch.qty_remaining),
      };
    });
}

function addStockCount(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ الجرد مطلوب');
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) fail('الجرد مفيهوش أي صنف');

  const current = {};
  for (const row of stockRows()) current[row.code] = row.qty;

  const count = insert('stock_counts', { date: date, note: body.note || null, created_at: stamp() });
  const resultLines = [];

  for (const line of lines) {
    const item = getItem(line.item || '');
    const counted = toNum(line.counted_qty);
    if (counted < 0) fail('الكمية المعدودة مش ممكن تكون بالسالب');
    const systemQty = toNum(current[item.code]);
    const difference = r3(counted - systemQty);
    insert('stock_count_lines', {
      count_id: count.id,
      item_id: item.id,
      system_qty: systemQty,
      counted_qty: counted,
      difference: difference,
    });
    resultLines.push({
      item_code: item.code,
      item_name: item.name,
      system_qty: r3(systemQty),
      counted_qty: counted,
      difference: difference,
    });
  }

  save();
  return { id: count.id, date: date, lines: resultLines };
}

function listStockCounts() {
  const db = load();
  return db.stock_counts
    .slice()
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(count => {
      const entry = Object.assign({}, count);
      entry.lines = db.stock_count_lines
        .filter(line => line.count_id === count.id)
        .map(line => {
          const item = db.items.find(row => row.id === line.item_id) || {};
          return Object.assign({}, line, { item_code: item.code || '', item_name: item.name || '' });
        })
        .sort((a, b) => String(a.item_code).localeCompare(String(b.item_code)));
      return entry;
    });
}

// ============================================================
// المخازن والتحويل
// ============================================================
function listLocations() {
  return load().locations.slice().sort((a, b) => a.id - b.id);
}

function addLocation(name) {
  const db = load();
  const clean = String(name || '').trim();
  if (!clean) fail('اسم المخزن مطلوب');
  if (db.locations.some(row => row.name === clean)) fail('فيه مكان بالاسم ده بالفعل');
  insert('locations', { name: clean, active: 1, created_at: stamp() });
  save();
  return listLocations();
}

function transferStock(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ التحويل مطلوب (زي 2026-12-13)');
  const qty = toNum(body.qty);
  if (qty <= 0) fail('كمية التحويل لازم تكون أكبر من صفر');

  const batch = db.batches.find(row => row.batch_no === String(body.batch || '').trim());
  if (!batch) fail('مفيش باتش بالرقم «' + body.batch + '»');

  const destination = db.locations.find(row => row.id === Number(body.to_location));
  if (!destination) fail('المخزن اللي بتحوّل ليه مش موجود');
  const fromLocation = toNum(batch.location_id) || 1;
  if (destination.id === fromLocation) fail('البضاعة في المكان ده بالفعل');

  if (toNum(batch.qty_remaining) + EPS < qty) {
    fail('الباقي في الباتش ' + toNum(batch.qty_remaining).toFixed(3) +
      ' بس، مش كفاية لتحويل ' + qty.toFixed(3));
  }

  const year = date.slice(0, 4);
  const count = db.stock_transfers.filter(row => String(row.number).indexOf('TR-' + year + '-') === 0).length;
  const number = 'TR-' + year + '-' + String(count + 1).padStart(4, '0');

  const prefix = batch.batch_no + '-L' + destination.id;
  const parts = db.batches.filter(row => String(row.batch_no).indexOf(prefix + '-') === 0).length;
  const newBatchNo = prefix + '-' + (parts + 1);

  batch.qty_remaining = toNum(batch.qty_remaining) - qty;
  insert('batches', {
    purchase_line_id: batch.purchase_line_id,
    item_id: batch.item_id,
    batch_no: newBatchNo,
    date: batch.date,
    qty_in: qty,
    qty_remaining: qty,
    unit_cost: toNum(batch.unit_cost),
    location_id: destination.id,
  });
  insert('stock_transfers', {
    number: number,
    date: date,
    batch_id: batch.id,
    from_location: fromLocation,
    to_location: destination.id,
    qty: qty,
    unit_cost: toNum(batch.unit_cost),
    note: body.note || null,
    created_at: stamp(),
  });
  save();

  return {
    number: number,
    date: date,
    batch_no: batch.batch_no,
    new_batch_no: newBatchNo,
    qty: qty,
    to: destination.name,
  };
}

function listTransfers() {
  const db = load();
  return db.stock_transfers
    .slice()
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(row => {
      const batch = db.batches.find(b => b.id === row.batch_id) || {};
      const item = db.items.find(i => i.id === batch.item_id) || {};
      const from = db.locations.find(l => l.id === row.from_location) || {};
      const to = db.locations.find(l => l.id === row.to_location) || {};
      return Object.assign({}, row, {
        batch_no: batch.batch_no || '',
        item_code: item.code || '',
        item_name: item.name || '',
        from_name: from.name || '',
        to_name: to.name || '',
      });
    });
}

// ============================================================
// التقارير
// ============================================================
function reportBalances(until) {
  const db = load();
  const customers = db.customers
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(row => ({ code: row.code, name: row.name, balance: customerBalance(row.id, until) }));

  const suppliers = db.suppliers
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(row => ({ code: row.code, name: row.name, balance: supplierBalance(row.id, until) }));

  return {
    customers: customers,
    suppliers: suppliers,
    total_receivable: r2(customers.reduce((sum, row) => sum + toNum(row.balance), 0)),
    total_payable: r2(suppliers.reduce((sum, row) => sum + toNum(row.balance), 0)),
  };
}

function reportCash(until) {
  const accounts = moneyBalances(until);
  return {
    accounts: accounts,
    total: r2(accounts.reduce((sum, row) => sum + toNum(row.balance), 0)),
  };
}

function reportStockValue() {
  const db = load();
  const items = db.items
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(item => {
      const batches = db.batches.filter(batch => batch.item_id === item.id);
      const qty = r3(batches.reduce((sum, batch) => sum + toNum(batch.qty_remaining), 0));
      const value = r2(batches.reduce((sum, batch) => sum + toNum(batch.qty_remaining) * toNum(batch.unit_cost), 0));
      return {
        code: item.code,
        name: item.name,
        qty: qty,
        value: value,
        avg_cost: qty ? r2(value / qty) : 0,
      };
    });

  const totalValue = r2(items.reduce((sum, row) => sum + toNum(row.value), 0));
  const totalQty = r3(items.reduce((sum, row) => sum + toNum(row.qty), 0));
  return {
    items: items,
    total_qty: totalQty,
    total_value: totalValue,
    avg_cost: totalQty ? r2(totalValue / totalQty) : 0,
  };
}

function monthRange(month) {
  const clean = String(month || '').trim();
  if (clean.length !== 7 || clean[4] !== '-') fail('الشهر لازم يكون بالشكل 2026-12');
  return [clean + '-01', clean + '-31'];
}

function sumRows(rows, field, start, end, dateField) {
  let total = 0;
  for (const row of rows) {
    const date = row[dateField || 'date'];
    if (date < start || date > end) continue;
    total += toNum(row[field]);
  }
  return total;
}

function reportMonth(month) {
  const db = load();
  const range = monthRange(month);
  const start = range[0];
  const end = range[1];

  const salesTotalRaw = sumRows(db.sales, 'total', start, end);
  let salesCost = sumRows(db.sales, 'total_cost', start, end);

  let kgSold = 0;
  for (const line of db.sale_lines) {
    const sale = db.sales.find(row => row.id === line.sale_id);
    if (!sale || sale.date < start || sale.date > end) continue;
    kgSold += toNum(line.qty) * toNum(line.factor || 1);
  }

  let kgBought = 0;
  for (const line of db.purchase_lines) {
    const purchase = db.purchases.find(row => row.id === line.purchase_id);
    if (!purchase || purchase.date < start || purchase.date > end) continue;
    kgBought += toNum(line.qty);
  }

  const expensesTotal = sumRows(db.expenses, 'amount', start, end);
  const collectionsTotal = sumRows(db.collections, 'amount', start, end);
  const purchasesTotal = sumRows(db.purchases, 'total', start, end);
  const returnsTotal = sumRows(db.sale_returns, 'total', start, end);
  const returnsCost = sumRows(db.sale_returns, 'total_cost', start, end);
  const damageCost = sumRows(db.damages, 'cost', start, end);
  const purchaseReturnsTotal = sumRows(db.purchase_returns, 'total', start, end);

  let kgReturned = 0;
  for (const line of db.sale_return_lines) {
    const doc = db.sale_returns.find(row => row.id === line.return_id);
    if (!doc || doc.date < start || doc.date > end) continue;
    kgReturned += toNum(line.qty);
  }

  let operatingTotal = 0;
  for (const row of db.operating_costs) {
    if (row.month === month) operatingTotal += toNum(row.total);
  }

  const salesBeforeReturns = salesTotalRaw;
  const salesTotal = salesTotalRaw - returnsTotal;
  salesCost = salesCost - returnsCost;
  const netKgSold = kgSold - kgReturned;

  const grossProfit = salesTotal - salesCost;
  const netProfit = grossProfit - expensesTotal - operatingTotal - damageCost;

  return {
    month: month,
    sales_total: r2(salesTotal),
    sales_before_returns: r2(salesBeforeReturns),
    returns_total: r2(returnsTotal),
    returns_cost: r2(returnsCost),
    sales_cost: r2(salesCost),
    gross_profit: r2(grossProfit),
    purchases_total: r2(purchasesTotal),
    purchase_returns_total: r2(purchaseReturnsTotal),
    damage_cost: r2(damageCost),
    collections_total: r2(collectionsTotal),
    expenses_total: r2(expensesTotal),
    operating_total: r2(operatingTotal),
    net_profit: r2(netProfit),
    kg_sold: r3(netKgSold),
    kg_returned: r3(kgReturned),
    kg_bought: r3(kgBought),
    operating_per_kg: netKgSold ? r2(operatingTotal / netKgSold) : 0,
    full_cost_per_kg: netKgSold ? r2((salesCost + operatingTotal) / netKgSold) : 0,
  };
}

function reportDay(date) {
  const db = load();
  const clean = String(date || '').trim();

  let invoices = 0;
  let salesTotalRaw = 0;
  let salesPaid = 0;
  let salesCost = 0;
  for (const sale of db.sales) {
    if (sale.date !== clean) continue;
    invoices += 1;
    salesTotalRaw += toNum(sale.total);
    salesPaid += toNum(sale.paid_amount);
    salesCost += toNum(sale.total_cost);
  }

  let returnsDocs = 0;
  let returnsTotal = 0;
  let returnsCost = 0;
  let returnsRefunded = 0;
  for (const row of db.sale_returns) {
    if (row.date !== clean) continue;
    returnsDocs += 1;
    returnsTotal += toNum(row.total);
    returnsCost += toNum(row.total_cost);
    returnsRefunded += toNum(row.refund_amount);
  }

  let damageDocs = 0;
  let damageQty = 0;
  let damageCost = 0;
  for (const row of db.damages) {
    if (row.date !== clean) continue;
    damageDocs += 1;
    damageQty += toNum(row.qty);
    damageCost += toNum(row.cost);
  }

  let purchaseReturnTotal = 0;
  let purchaseReturnReceived = 0;
  for (const row of db.purchase_returns) {
    if (row.date !== clean) continue;
    purchaseReturnTotal += toNum(row.total);
    purchaseReturnReceived += toNum(row.received_amount);
  }

  let moneyIn = 0;
  let moneyOut = 0;
  for (const row of moneyMovements()) {
    if (row.date !== clean) continue;
    moneyIn += toNum(row.money_in);
    moneyOut += toNum(row.money_out);
  }

  const salesTotal = salesTotalRaw - returnsTotal;
  const netSalesCost = salesCost - returnsCost;
  const balances = reportBalances(clean);
  const cash = reportCash(clean);

  return {
    date: clean,
    sales_invoices: invoices,
    sales_total: r2(salesTotal),
    sales_before_returns: r2(salesTotalRaw),
    sales_paid: r2(salesPaid),
    sales_credit: r2(salesTotalRaw - salesPaid),
    sales_cost: r2(netSalesCost),
    sales_profit: r2(salesTotal - netSalesCost),
    returns_documents: returnsDocs,
    returns_total: r2(returnsTotal),
    returns_refunded: r2(returnsRefunded),
    damage_documents: damageDocs,
    damage_qty: r3(damageQty),
    damage_cost: r2(damageCost),
    purchase_returns_total: r2(purchaseReturnTotal),
    purchase_returns_received: r2(purchaseReturnReceived),
    collections: r2(sumRows(db.collections, 'amount', clean, clean)),
    purchases_total: r2(sumRows(db.purchases, 'total', clean, clean)),
    purchases_paid: r2(sumRows(db.purchases, 'paid_amount', clean, clean)),
    supplier_payments: r2(sumRows(db.supplier_payments, 'amount', clean, clean)),
    expenses: r2(sumRows(db.expenses, 'amount', clean, clean)),
    money_in: r2(moneyIn),
    money_out: r2(moneyOut),
    net_cash: r2(moneyIn - moneyOut),
    total_receivable: balances.total_receivable,
    total_payable: balances.total_payable,
    cash_by_method: cash.accounts,
    cash_total: cash.total,
  };
}

// ============================================================
// التحصيل والسداد والمصاريف وتكلفة الشهر (زي payments.py)
// ============================================================
function addCollection(body) {
  const person = getCustomer(body.customer || '');
  const method = checkMethod(body.method || 'نقدي');
  const amount = toNum(body.amount);
  if (amount <= 0) fail('مبلغ التحصيل لازم يكون أكبر من صفر');
  if (!String(body.date || '').trim()) fail('تاريخ التحصيل مطلوب');

  insert('collections', {
    date: String(body.date).trim(),
    customer_id: person.id,
    amount: amount,
    method: method,
    note: body.note || null,
    created_at: stamp(),
  });
  save();
  return { customer_code: person.code, amount: amount };
}

function listCollections(start, end) {
  const db = load();
  return db.collections
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)))
    .map(row => {
      const person = db.customers.find(c => c.id === row.customer_id) || {};
      return Object.assign({}, row, { customer_code: person.code || '', customer_name: person.name || '' });
    });
}

function addSupplierPayment(body) {
  const person = getSupplier(body.supplier || '');
  const method = checkMethod(body.method || 'نقدي');
  const amount = toNum(body.amount);
  if (amount <= 0) fail('مبلغ السداد لازم يكون أكبر من صفر');
  if (!String(body.date || '').trim()) fail('تاريخ السداد مطلوب');

  insert('supplier_payments', {
    date: String(body.date).trim(),
    supplier_id: person.id,
    amount: amount,
    method: method,
    note: body.note || null,
    created_at: stamp(),
  });
  save();
  return { supplier_code: person.code, amount: amount };
}

function listSupplierPayments(start, end) {
  const db = load();
  return db.supplier_payments
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)))
    .map(row => {
      const person = db.suppliers.find(s => s.id === row.supplier_id) || {};
      return Object.assign({}, row, { supplier_code: person.code || '', supplier_name: person.name || '' });
    });
}

function addExpense(body) {
  const method = checkMethod(body.method || 'نقدي');
  const amount = toNum(body.amount);
  const category = String(body.category || '').trim();
  if (amount <= 0) fail('مبلغ المصروف لازم يكون أكبر من صفر');
  if (!category) fail('نوع المصروف مطلوب (بنزين، صيانة، تغليف...)');
  if (!String(body.date || '').trim()) fail('تاريخ المصروف مطلوب');

  insert('expenses', {
    date: String(body.date).trim(),
    category: category,
    amount: amount,
    method: method,
    note: body.note || null,
    created_at: stamp(),
  });
  save();
  return { category: category, amount: amount };
}

function listExpenses(start, end) {
  return load().expenses
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)));
}

const OPERATING_FIELDS = ['rent', 'salaries', 'transport', 'electricity', 'internet', 'packing', 'ads', 'other'];

function setOperatingCost(month, data) {
  const clean = String(month || '').trim();
  if (clean.length !== 7 || clean[4] !== '-') fail('الشهر لازم يكون بالشكل 2026-12');

  const values = {};
  for (const field of OPERATING_FIELDS) {
    const value = toNum(data[field]);
    if (value < 0) fail('قيمة «' + field + '» مش ممكن تكون بالسالب');
    values[field] = value;
  }
  const total = r2(OPERATING_FIELDS.reduce((sum, field) => sum + values[field], 0));
  const method = checkMethod(data.method || 'نقدي');
  const date = String(data.date || '').trim() || clean + '-01';

  const db = load();
  const existing = db.operating_costs.find(row => row.month === clean);
  if (existing) {
    Object.assign(existing, values, { date: date, total: total, method: method, note: data.note || null });
  } else {
    insert('operating_costs', Object.assign({
      month: clean,
      date: date,
      total: total,
      method: method,
      note: data.note || null,
      created_at: stamp(),
    }, values));
  }
  save();
  return db.operating_costs.find(row => row.month === clean);
}

function listOperatingCosts() {
  return load().operating_costs.slice().sort((a, b) => (a.month < b.month ? -1 : 1));
}

function transferMoney(body) {
  const from = checkMethod(body.from_method);
  const to = checkMethod(body.to_method);
  if (from === to) fail('مش ممكن تحوّل لنفس الطريقة');
  const amount = toNum(body.amount);
  if (amount <= 0) fail('مبلغ التحويل لازم يكون أكبر من صفر');

  const balances = moneyBalances();
  const account = balances.find(row => row.method === from);
  if (amount > toNum(account.balance) + 0.009) {
    fail('الرصيد في «' + from + '» مش كفاية: متاح ' + toNum(account.balance).toFixed(2) + ' ج.م');
  }

  insert('transfers', {
    date: String(body.date || '').trim() || todayISO(),
    from_method: from,
    to_method: to,
    amount: amount,
    note: body.note || null,
    created_at: stamp(),
  });
  save();
  return { from_method: from, to_method: to, amount: amount };
}

function todayISO() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

// ============================================================
// التحليلات (زي analysis.py)
// ============================================================
function analysisRange(month) {
  return monthRange(month);
}

function customerStatement(code) {
  const db = load();
  const customer = db.customers.find(row => row.code === String(code || ''));
  if (!customer) fail('مفيش عميل بالكود «' + code + '»');

  const movements = [];
  movements.push({
    date: '', document: '—', kind: 'رصيد افتتاحي',
    debit: r2(customer.opening_balance), credit: 0, order: 0,
  });

  for (const sale of db.sales) {
    if (sale.customer_id !== customer.id) continue;
    movements.push({
      date: sale.date, document: sale.number, kind: 'فاتورة بيع',
      debit: r2(sale.total), credit: r2(sale.paid_amount), order: sale.id * 10,
    });
  }
  for (const row of db.collections) {
    if (row.customer_id !== customer.id) continue;
    movements.push({
      date: row.date, document: '—', kind: 'تحصيل',
      debit: 0, credit: r2(row.amount), order: row.id * 10 + 1,
    });
  }
  for (const doc of db.sale_returns) {
    if (doc.customer_id !== customer.id) continue;
    movements.push({
      date: doc.date, document: doc.number, kind: 'مرتجع بيع',
      debit: r2(doc.refund_amount), credit: r2(doc.total), order: doc.id * 10 + 2,
    });
  }

  movements.sort((a, b) => (a.date === b.date ? a.order - b.order : (a.date < b.date ? -1 : 1)));

  let running = 0;
  const rows = [];
  for (const row of movements) {
    running = r2(running + row.debit - row.credit);
    rows.push({
      date: row.date, document: row.document, kind: row.kind,
      debit: row.debit, credit: row.credit, balance: running,
    });
  }

  return {
    customer_code: customer.code,
    customer_name: customer.name,
    rows: rows,
    closing_balance: r2(running),
  };
}

function supplierStatement(code) {
  const db = load();
  const supplier = db.suppliers.find(row => row.code === String(code || ''));
  if (!supplier) fail('مفيش مورد بالكود «' + code + '»');

  // نفس منطق كشف العميل بس بالمقلوب:
  // الرصيد = اللي اتحسب علينا (دائن) − اللي دفعناه (مدين)
  const movements = [];
  movements.push({
    date: '', document: '—', kind: 'رصيد افتتاحي',
    debit: 0, credit: r2(supplier.opening_balance), order: 0,
  });

  for (const purchase of db.purchases) {
    if (purchase.supplier_id !== supplier.id) continue;
    movements.push({
      date: purchase.date, document: purchase.number, kind: 'فاتورة شراء',
      debit: r2(purchase.paid_amount), credit: r2(purchase.total), order: purchase.id * 10,
    });
  }
  for (const row of db.supplier_payments) {
    if (row.supplier_id !== supplier.id) continue;
    movements.push({
      date: row.date, document: '—', kind: 'سداد للمورد',
      debit: r2(row.amount), credit: 0, order: row.id * 10 + 1,
    });
  }
  for (const doc of db.purchase_returns) {
    if (doc.supplier_id !== supplier.id) continue;
    movements.push({
      date: doc.date, document: doc.number, kind: 'مرتجع شراء',
      debit: r2(doc.total), credit: r2(doc.received_amount), order: doc.id * 10 + 2,
    });
  }

  movements.sort((a, b) => (a.date === b.date ? a.order - b.order : (a.date < b.date ? -1 : 1)));

  let running = 0;
  const rows = [];
  for (const row of movements) {
    running = r2(running + row.credit - row.debit);
    rows.push({
      date: row.date, document: row.document, kind: row.kind,
      debit: row.debit, credit: row.credit, balance: running,
    });
  }

  return {
    supplier_code: supplier.code,
    supplier_name: supplier.name,
    rows: rows,
    closing_balance: r2(running),
  };
}

function supplierPriceComparison(options) {
  const db = load();
  const flagPercent = toNum((options && options.flag_percent) || 10) || 10;

  // بنجمع كل سطر شراء: الصنف + المورد + السعر (سعر الوحدة الأساسية)
  const byItem = {};

  for (const line of db.purchase_lines) {
    const purchase = db.purchases.find(row => row.id === line.purchase_id);
    if (!purchase) continue;
    const item = db.items.find(row => row.id === line.item_id);
    if (!item) continue;
    const supplier = db.suppliers.find(row => row.id === purchase.supplier_id);
    if (!supplier) continue;

    const price = toNum(line.unit_price);
    const qty = toNum(line.qty);
    if (price <= 0) continue;

    const entry = byItem[item.id] || (byItem[item.id] = { item: item, suppliers: {} });
    const row = entry.suppliers[supplier.id] || (entry.suppliers[supplier.id] = {
      code: supplier.code,
      name: supplier.name,
      invoices: 0,
      quotes: 0,
      qty: 0,
      value: 0,
      min_price: price,
      max_price: price,
      last_price: price,
      last_date: purchase.date,
      last_source: 'فاتورة شراء',
      quote_price: null,
      quote_date: null,
    });

    row.invoices += 1;
    row.qty = r3(row.qty + qty);
    row.value = r2(row.value + price * qty);
    if (price < row.min_price) row.min_price = price;
    if (price > row.max_price) row.max_price = price;
    if (purchase.date >= row.last_date) {
      row.last_date = purchase.date;
      row.last_price = price;
      row.last_source = 'فاتورة شراء';
    }
  }

  // عروض أسعار الموردين: سعر متسجل من غير فاتورة — بيدخل جنب أسعار الفواتير
  for (const quote of (db.supplier_quotes || [])) {
    const item = db.items.find(row => row.id === quote.item_id);
    const supplier = db.suppliers.find(row => row.id === quote.supplier_id);
    if (!item || !supplier) continue;

    const price = toNum(quote.unit_price);
    if (price <= 0) continue;

    const entry = byItem[item.id] || (byItem[item.id] = { item: item, suppliers: {} });
    const row = entry.suppliers[supplier.id] || (entry.suppliers[supplier.id] = {
      code: supplier.code,
      name: supplier.name,
      invoices: 0,
      quotes: 0,
      qty: 0,
      value: 0,
      min_price: price,
      max_price: price,
      last_price: price,
      last_date: quote.date,
      last_source: 'عرض سعر',
      quote_price: null,
      quote_date: null,
    });

    row.quotes = (row.quotes || 0) + 1;
    if (!row.quote_date || quote.date >= row.quote_date) {
      row.quote_date = quote.date;
      row.quote_price = price;
    }
    if (!row.last_date || quote.date >= row.last_date) {
      row.last_date = quote.date;
      row.last_price = price;
      row.last_source = 'عرض سعر';
    }
  }

  const items = [];

  for (const id in byItem) {
    const entry = byItem[id];
    const suppliers = Object.keys(entry.suppliers)
      .map(key => {
        const row = entry.suppliers[key];
        return {
          code: row.code,
          name: row.name,
          invoices: row.invoices,
          qty: r3(row.qty),
          last_price: r2(row.last_price),
          last_date: row.last_date,
          last_source: row.last_source || 'فاتورة شراء',
          last_stale: (daysSince(row.last_date) || 0) > QUOTE_STALE_DAYS,
          quotes: row.quotes || 0,
          quote_price: row.quote_price === null || row.quote_price === undefined ? null : r2(row.quote_price),
          quote_date: row.quote_date || null,
          min_price: r2(row.min_price),
          max_price: r2(row.max_price),
          avg_price: row.qty ? r2(row.value / row.qty) : r2(row.last_price),
        };
      })
      .sort((a, b) => (a.last_price === b.last_price ? a.name.localeCompare(b.name) : a.last_price - b.last_price));

    const cheapest = suppliers[0] || null;
    const priciest = suppliers.length > 1 ? suppliers[suppliers.length - 1] : null;
    const spread = cheapest && priciest ? r2(priciest.last_price - cheapest.last_price) : 0;
    const spreadPercent = cheapest && cheapest.last_price > 0
      ? r2(spread / cheapest.last_price * 100)
      : 0;

    items.push({
      code: entry.item.code,
      name: entry.item.name,
      unit: entry.item.unit,
      suppliers: suppliers,
      suppliers_count: suppliers.length,
      cheapest: cheapest,
      priciest: priciest,
      spread: spread,
      spread_percent: spreadPercent,
      flagged: suppliers.length > 1 && spreadPercent >= flagPercent - 0.0001,
    });
  }

  items.sort((a, b) => {
    if (a.flagged !== b.flagged) return a.flagged ? -1 : 1;
    return String(a.name).localeCompare(String(b.name));
  });

  const flagged = items.filter(row => row.flagged);

  return {
    flag_percent: flagPercent,
    items: items,
    flagged_count: flagged.length,
    items_count: items.length,
    suppliers_count: db.suppliers.length,
    max_spread_percent: items.reduce((max, row) => (row.spread_percent > max ? row.spread_percent : max), 0),
  };
}

function itemPrices(code) {
  const wanted = String(code || '').trim().toUpperCase();
  const comparison = supplierPriceComparison({ flag_percent: 5 });
  const item = comparison.items.find(row => row.code === wanted);

  if (!item) {
    return {
      code: wanted, name: '', unit: '',
      suppliers: [], cheapest: null, suppliers_count: 0, spread_percent: 0,
    };
  }

  return {
    code: item.code,
    name: item.name,
    unit: item.unit,
    suppliers: item.suppliers,
    cheapest: item.cheapest,
    suppliers_count: item.suppliers_count,
    spread_percent: item.spread_percent,
  };
}

// ============================================================
// استيراد فواتير من ملف + تصدير كل حاجة
// ============================================================
function importInvoices(body) {
  const payload = body || {};
  const sales = Array.isArray(payload.sales) ? payload.sales : [];
  const purchases = Array.isArray(payload.purchases) ? payload.purchases : [];
  const collections = Array.isArray(payload.collections) ? payload.collections : [];

  if (!sales.length && !purchases.length && !collections.length) {
    fail('الملف مفيهوش فواتير ولا تحصيلات');
  }

  const out = {
    sales: { added: [], rejected: [] },
    purchases: { added: [], rejected: [] },
    collections: { added: [], rejected: [] },
  };

  const sameNumber = (list, number) => list.some(row =>
    String(row.number || '').trim().toLowerCase() === String(number || '').trim().toLowerCase());

  for (const row of purchases) {
    const number = String((row && row.number) || '').trim();
    if (!number) {
      out.purchases.rejected.push({ number: '', reason: 'من غير رقم فاتورة' });
      continue;
    }
    if (sameNumber(load().purchases, number)) {
      out.purchases.rejected.push({ number: number, reason: 'رقم الفاتورة موجود بالفعل' });
      continue;
    }
    try {
      const saved = createPurchase(row);
      out.purchases.added.push({ number: saved.number, total: saved.total });
    } catch (error) {
      out.purchases.rejected.push({ number: number, reason: error.message || String(error) });
    }
  }

  for (const row of sales) {
    const number = String((row && row.number) || '').trim();
    if (!number) {
      out.sales.rejected.push({ number: '', reason: 'من غير رقم فاتورة' });
      continue;
    }
    if (sameNumber(load().sales, number)) {
      out.sales.rejected.push({ number: number, reason: 'رقم الفاتورة موجود بالفعل' });
      continue;
    }
    try {
      const saved = createSale(row);
      out.sales.added.push({ number: saved.number, total: saved.total });
    } catch (error) {
      out.sales.rejected.push({ number: number, reason: error.message || String(error) });
    }
  }

  for (const row of collections) {
    try {
      const person = getCustomer((row && row.customer) || '');
      const amount = toNum(row && row.amount);
      const date = String((row && row.date) || '').trim();
      const method = checkMethod((row && row.method) || 'نقدي');
      const dup = load().collections.some(old =>
        old.date === date && old.customer_id === person.id &&
        Math.abs(toNum(old.amount) - amount) < 0.009 && old.method === method);
      if (dup) {
        out.collections.rejected.push({ date: date, customer: person.code, reason: 'التحصيل مسجل بالفعل' });
        continue;
      }
      addCollection(row);
      out.collections.added.push({ date: date, customer: person.code, amount: amount });
    } catch (error) {
      out.collections.rejected.push({
        date: String((row && row.date) || ''),
        customer: String((row && row.customer) || ''),
        reason: error.message || String(error),
      });
    }
  }

  return out;
}

function exportData(kind) {
  const db = load();
  const wanted = String(kind || 'all');

  const sections = {
    items: db.items,
    customers: db.customers,
    suppliers: db.suppliers,
    sales: db.sales,
    sale_lines: db.sale_lines,
    purchases: db.purchases,
    purchase_lines: db.purchase_lines,
    collections: db.collections,
    supplier_payments: db.supplier_payments,
    expenses: db.expenses,
    operating_costs: db.operating_costs,
    damages: db.damages,
    sale_returns: db.sale_returns,
    purchase_returns: db.purchase_returns,
    batches: db.batches,
    supplier_quotes: db.supplier_quotes || [],
    payment_accounts: db.payment_accounts,
    settings: db.settings,
  };

  if (wanted === 'all') {
    return { type: 'cremiza-data', version: 1, generated_at: stamp(), data: sections };
  }

  if (!(wanted in sections)) fail('مفيش قسم اسمه «' + wanted + '»');
  return {
    type: 'cremiza-' + wanted,
    version: 1,
    generated_at: stamp(),
    count: Array.isArray(sections[wanted]) ? sections[wanted].length : 1,
    items: sections[wanted],
  };
}

function exportReports() {
  const month = todayISO().slice(0, 7);
  return {
    type: 'cremiza-reports',
    version: 1,
    generated_at: stamp(),
    month: month,
    day: reportDay(todayISO()),
    month_summary: reportMonth(month),
    balances: reportBalances(),
    stock_value: reportStockValue(),
    supplier_prices: supplierPriceComparison({ flag_percent: 10 }),
    aged_debts: agedDebts(todayISO()),
    cash_flow: cashFlow(6),
  };
}

function listAttachments() {
  return load().attachments.slice().sort((a, b) => (a.id < b.id ? 1 : -1));
}

function addAttachmentMeta(body) {
  const row = body || {};
  const kind = String(row.kind || '').trim();
  if (['purchase', 'expense', 'collection', 'sale', 'other'].indexOf(kind) === -1) {
    fail('نوع المستند مش معروف');
  }
  const created = insert('attachments', {
    kind: kind,
    ref_id: row.ref_id === null || row.ref_id === undefined ? null : Number(row.ref_id),
    ref_label: row.ref_label || null,
    name: String(row.name || 'مرفق').slice(0, 120),
    mime: row.mime || '',
    size: toNum(row.size),
    created_at: stamp(),
  });
  save();
  return created;
}

function removeAttachmentMeta(id) {
  const db = load();
  const wanted = Number(id);
  const before = db.attachments.length;
  db.attachments = db.attachments.filter(row => Number(row.id) !== wanted);
  if (db.attachments.length === before) fail('المرفق مش موجود');
  save();
  return { removed: true };
}

// عروض الشراء: آخر سعر لكل مورد لكل صنف، بحجم العبوة والشحن بتاع آخر فاتورة
// عشان المقارنة تبقى بالتكلفة النهائية للكمية المطلوبة، مش بسعر الكيلو
// ============================================================
// عروض أسعار الموردين: سعر متسجل من غير فاتورة شراء
//
// العرض بيقول «المورد ده سعّره كذا في التاريخ ده» — ومش بيلمس مخزون
// ولا مستحق مورد ولا خزنة. المقارنة بتقراه زي أسعار الفواتير بالظبط،
// بس بيتعلم «عرض سعر» مش «شراء».
// ============================================================
const QUOTE_STALE_DAYS = 30;

function daysSince(date, today) {
  const then = new Date(String(date || '') + 'T00:00:00');
  const now = new Date(String(today || todayISO()) + 'T00:00:00');
  if (isNaN(then.getTime()) || isNaN(now.getTime())) return null;
  return Math.max(0, Math.round((now - then) / 86400000));
}

function quoteRow(quote) {
  const db = load();
  const item = db.items.find(row => row.id === quote.item_id);
  const supplier = db.suppliers.find(row => row.id === quote.supplier_id);
  const age = daysSince(quote.date);
  const factor = toNum(quote.factor) || 1;
  const basePrice = r2(toNum(quote.unit_price));

  return {
    id: quote.id,
    date: quote.date,
    item_code: item ? item.code : '',
    item_name: item ? item.name : '',
    unit: item ? item.unit : '',
    supplier_code: supplier ? supplier.code : '',
    supplier_name: supplier ? supplier.name : '',
    pack_unit: quote.unit || (item ? item.unit : ''),
    pack_factor: factor,
    price_per_kg: basePrice,
    pack_price: r2(basePrice * factor),
    shipping: quote.shipping === null || quote.shipping === undefined ? null : r2(toNum(quote.shipping)),
    shipping_known: !(quote.shipping === null || quote.shipping === undefined),
    age_days: age,
    stale: age !== null && age > QUOTE_STALE_DAYS,
    notes: quote.notes || null,
    created_at: quote.created_at || null,
  };
}

// استيراد ملفات عروض موردين (ملف مورد واحد أو ملف كل الموردين أو كذا ملف مع بعض)
function importSupplierQuotes(body) {
  const db = load();
  const payload = body || {};
  const files = Array.isArray(payload.files)
    ? payload.files
    : (Array.isArray(payload.suppliers) ? [payload] : [payload]);

  const out = {
    files: 0,
    added: [],
    skipped: [],
    suppliers_created: [],
    added_count: 0,
    skipped_count: 0,
  };

  // الملف ممكن يكون مورد واحد، أو كل الموردين
  function groupsOf(file) {
    if (file && Array.isArray(file.suppliers)) {
      return file.suppliers.filter(inner => inner && inner.supplier && Array.isArray(inner.quotes));
    }
    if (file && file.supplier && Array.isArray(file.quotes)) return [file];
    return [];
  }

  for (const file of files) {
    const groups = groupsOf(file);
    if (!groups.length) {
      out.skipped.push({ reason: 'الملف مش ملف عروض موردين', supplier: '', item: '', date: '' });
      continue;
    }
    out.files += 1;

    for (const group of groups) {
      const code = String((group.supplier && group.supplier.code) || '').trim().toUpperCase();
      const name = String((group.supplier && group.supplier.name) || '').trim();
      if (!code && !name) {
        out.skipped.push({ reason: 'المورد من غير كود ولا اسم', supplier: '', item: '', date: '' });
        continue;
      }

      // بنلاقي المورد بالكود الأول، وبعدين بالاسم — عشان الملف اللي جاي من بره
      // ما يعملش مورد مكرر لو هو متسجل عندك باسمه
      let supplier = code ? db.suppliers.find(row => row.code === code) : null;
      if (!supplier && name) {
        const flat = text => String(text || '').replace(/\s+/g, ' ').trim();
        supplier = db.suppliers.find(row => flat(row.name) === flat(name));
      }
      if (!supplier) {
        supplier = insert('suppliers', {
          code: code || nextPersonCode('suppliers', 'S'),
          name: name || code,
          phone: (group.supplier && group.supplier.phone) || null,
          address: null,
          opening_balance: 0,
          active: 1,
          created_at: stamp(),
        });
        out.suppliers_created.push(supplier.code);
      }
      const supplierCode = supplier.code;

      for (const raw of group.quotes) {
        const itemCode = String((raw && raw.item_code) || '').trim().toUpperCase();
        const date = String((raw && raw.date) || '').trim();
        const price = toNum(raw && raw.price_per_kg);
        const item = db.items.find(row => row.code === itemCode);
        const unitName = String((raw && (raw.pack_unit || raw.unit)) || (item ? item.unit : '')).trim();

        if (!item) {
          out.skipped.push({ supplier: supplierCode, item: itemCode, date: date, reason: 'الصنف مش موجود في الأصناف' });
          continue;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          out.skipped.push({ supplier: supplierCode, item: itemCode, date: date, reason: 'تاريخ العرض مش سليم' });
          continue;
        }
        if (price <= 0) {
          out.skipped.push({ supplier: supplierCode, item: itemCode, date: date, reason: 'سعر الكيلو مش سليم' });
          continue;
        }

        let factor = 1;
        try {
          factor = factorFor(item, unitName);
        } catch (error) {
          out.skipped.push({ supplier: supplierCode, item: itemCode, date: date, reason: 'الوحدة «' + unitName + '» مش على الصنف' });
          continue;
        }

        const shipping = raw.shipping === null || raw.shipping === undefined || raw.shipping === ''
          ? null
          : toNum(raw.shipping);
        if (shipping !== null && shipping < 0) {
          out.skipped.push({ supplier: supplierCode, item: itemCode, date: date, reason: 'الشحن بالسالب' });
          continue;
        }

        // نفس العرض بالظبط متسجل قبل كده؟ (مهم لو الملف اترفع تاني)
        const duplicate = (db.supplier_quotes || []).some(row =>
          row.supplier_id === supplier.id &&
          row.item_id === item.id &&
          String(row.unit || '') === unitName &&
          row.date === date &&
          Math.abs(toNum(row.unit_price) - price) < 0.005);
        if (duplicate) {
          out.skipped.push({ supplier: supplierCode, item: itemCode, date: date, reason: 'متسجل قبل كده' });
          continue;
        }

        insert('supplier_quotes', {
          date: date,
          supplier_id: supplier.id,
          item_id: item.id,
          unit: unitName,
          factor: factor,
          unit_price: price,
          shipping: shipping,
          notes: raw.notes || null,
          created_at: stamp(),
        });
        out.added.push({ supplier: supplierCode, item: itemCode, date: date, price_per_kg: r2(price) });
      }
    }
  }

  save();
  out.added_count = out.added.length;
  out.skipped_count = out.skipped.length;
  return out;
}

// ملف JSON لعروض مورد واحد — ينفع يتبعت للمورد نفسه أو يتراجع بره البرنامج
function supplierQuotesExport(supplierCode) {
  const db = load();
  const supplier = getSupplier(supplierCode);
  const rows = (db.supplier_quotes || [])
    .filter(quote => quote.supplier_id === supplier.id)
    .map(quoteRow)
    .sort((a, b) => (a.item_code === b.item_code
      ? (a.date < b.date ? 1 : -1)
      : String(a.item_code).localeCompare(String(b.item_code))));

  return {
    type: 'cremiza-supplier-quotes',
    version: 1,
    generated_at: stamp(),
    supplier: { code: supplier.code, name: supplier.name, phone: supplier.phone || null },
    count: rows.length,
    quotes: rows.map(row => ({
      date: row.date,
      age_days: row.age_days,
      stale: row.stale,
      item_code: row.item_code,
      item_name: row.item_name,
      unit: row.unit,
      pack_unit: row.pack_unit,
      pack_factor: row.pack_factor,
      price_per_kg: row.price_per_kg,
      pack_price: row.pack_price,
      shipping: row.shipping,
      shipping_known: row.shipping_known,
      notes: row.notes,
    })),
  };
}

// ملف واحد فيه كل الموردين اللي عندهم عروض
function supplierQuotesExportAll() {
  const db = load();
  const suppliers = [];

  for (const supplier of db.suppliers) {
    const rows = (db.supplier_quotes || []).filter(quote => quote.supplier_id === supplier.id);
    if (!rows.length) continue;
    suppliers.push(supplierQuotesExport(supplier.code));
  }

  return {
    type: 'cremiza-suppliers-quotes',
    version: 1,
    generated_at: stamp(),
    suppliers_count: suppliers.length,
    quotes_count: suppliers.reduce((sum, row) => sum + row.count, 0),
    suppliers: suppliers,
  };
}

function listSupplierQuotes() {
  const db = load();
  return (db.supplier_quotes || [])
    .slice()
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(quoteRow);
}

function createSupplierQuote(body) {
  const db = load();
  const date = String(body.date || '').trim() || todayISO();
  const supplier = getSupplier(body.supplier || '');
  const item = getItem(body.item || '');

  const unitName = String(body.unit || item.unit || '').trim();
  const factor = factorFor(item, unitName);

  const price = toNum(body.price);
  if (price <= 0) fail('سعر العرض لازم يكون أكبر من صفر');

  const rawShipping = body.shipping;
  const shipping = rawShipping === '' || rawShipping === null || rawShipping === undefined
    ? null
    : toNum(rawShipping);
  if (shipping !== null && shipping < 0) fail('الشحن مش ممكن يكون بالسالب');

  const basePrice = factor ? price / factor : price;

  const quote = insert('supplier_quotes', {
    date: date,
    supplier_id: supplier.id,
    item_id: item.id,
    unit: unitName,
    factor: factor,
    unit_price: basePrice,
    shipping: shipping,
    notes: body.notes || null,
    created_at: stamp(),
  });
  save();
  return quoteRow(quote);
}

function deleteSupplierQuote(quoteId) {
  const db = load();
  const list = db.supplier_quotes || [];
  const index = list.findIndex(row => row.id === Number(quoteId));
  if (index === -1) fail('مفيش عرض سعر بالرقم ' + quoteId);
  list.splice(index, 1);
  save();
  return { deleted: true, id: Number(quoteId) };
}

// الأحدث بيكسب: نفس اليوم → العرض المسجل أحدث
function newerOffer(a, b) {
  if (a.date !== b.date) return a.date > b.date;
  const rank = row => (row.source === 'quote' ? 1 : 0);
  if (rank(a) !== rank(b)) return rank(a) > rank(b);
  return (a.quote_id || a.purchase_id || 0) >= (b.quote_id || b.purchase_id || 0);
}

function purchaseOffers() {
  const db = load();
  const offers = [];

  for (const line of db.purchase_lines) {
    const purchase = db.purchases.find(row => row.id === line.purchase_id);
    if (!purchase) continue;
    const item = db.items.find(row => row.id === line.item_id);
    const supplier = db.suppliers.find(row => row.id === purchase.supplier_id);
    if (!item || !supplier) continue;

    const price = toNum(line.unit_price);
    if (price <= 0) continue;

    const factor = toNum(line.factor) || 1;
    const extras = toNum(purchase.shipping) + toNum(purchase.packaging) + toNum(purchase.other_costs);

    offers.push({
      source: 'invoice',
      label: 'شراء',
      item_code: item.code,
      item_name: item.name,
      unit: item.unit,
      supplier_code: supplier.code,
      supplier_name: supplier.name,
      date: purchase.date,
      age_days: daysSince(purchase.date),
      stale: (daysSince(purchase.date) || 0) > QUOTE_STALE_DAYS,
      purchase_id: purchase.id,
      ref: 'فاتورة ' + purchase.number,
      pack_unit: line.unit || item.unit,
      pack_factor: factor,
      pack_price: r2(price * factor),
      price_per_kg: r2(price),
      packs: line.sacks === null || line.sacks === undefined ? null : toNum(line.sacks),
      line_qty: r3(toNum(line.qty)),
      shipping: r2(extras),
      // الشحن مش معروف لو الفاتورة مفيهاش أي مصاريف مسجلة
      shipping_known: extras > 0,
    });
  }

  // عروض أسعار الموردين: نفس شكل العرض بالظبط، بس من غير فاتورة
  for (const quote of (db.supplier_quotes || [])) {
    const row = quoteRow(quote);
    if (!row.item_code || !row.supplier_code || row.price_per_kg <= 0) continue;
    offers.push({
      source: 'quote',
      label: 'عرض سعر',
      item_code: row.item_code,
      item_name: row.item_name,
      unit: row.unit,
      supplier_code: row.supplier_code,
      supplier_name: row.supplier_name,
      date: row.date,
      age_days: row.age_days,
      stale: row.stale,
      quote_id: row.id,
      ref: 'عرض سعر ' + row.date,
      pack_unit: row.pack_unit,
      pack_factor: row.pack_factor,
      pack_price: row.pack_price,
      price_per_kg: row.price_per_kg,
      packs: null,
      line_qty: null,
      shipping: row.shipping === null ? 0 : row.shipping,
      shipping_known: row.shipping_known,
    });
  }

  // الأحدث بس لكل (صنف + مورد + حجم عبوة) — والقديم بيروح للسجل
  const latest = {};
  const history = [];
  for (const offer of offers) {
    const key = offer.item_code + '|' + offer.supplier_code + '|' + offer.pack_factor;
    const old = latest[key];
    if (!old) {
      latest[key] = offer;
    } else if (newerOffer(offer, old)) {
      history.push(old);
      latest[key] = offer;
    } else {
      history.push(offer);
    }
  }

  history.sort((a, b) => (a.date === b.date ? 0 : (a.date < b.date ? 1 : -1)));

  return {
    offers: Object.keys(latest).map(key => latest[key]),
    history: history.slice(0, 80),
    history_count: history.length,
    stale_days: QUOTE_STALE_DAYS,
  };
}

function agedDebts(asOf) {
  const db = load();
  const stampDate = String(asOf || todayISO());
  const asOfDate = new Date(stampDate + 'T00:00:00');
  const result = [];

  for (const customer of db.customers) {
    const invoices = db.sales
      .filter(row => row.customer_id === customer.id && row.date <= stampDate)
      .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)));
    if (!invoices.length) continue;

    let pool = 0;
    for (const row of db.collections) {
      if (row.customer_id === customer.id && row.date <= stampDate) pool += toNum(row.amount);
    }
    for (const row of db.sale_returns) {
      if (row.customer_id === customer.id && row.date <= stampDate) {
        pool += toNum(row.total) - toNum(row.refund_amount);
      }
    }

    const rows = [];
    const opening = toNum(customer.opening_balance);
    if (opening > 0) rows.push({ date: '2000-01-01', number: 'رصيد افتتاحي', outstanding: opening });
    for (const invoice of invoices) {
      const outstanding = toNum(invoice.total) - toNum(invoice.paid_amount);
      if (outstanding > 0.009) rows.push({ date: invoice.date, number: invoice.number, outstanding: outstanding });
    }

    for (const row of rows) {
      if (pool <= 0) break;
      const applied = Math.min(pool, row.outstanding);
      row.outstanding -= applied;
      pool -= applied;
    }

    const sums = { d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
    for (const row of rows) {
      if (row.outstanding <= 0.009) continue;
      const days = Math.floor((asOfDate - new Date(row.date + 'T00:00:00')) / 86400000);
      if (days <= 30) sums.d0_30 += row.outstanding;
      else if (days <= 60) sums.d31_60 += row.outstanding;
      else if (days <= 90) sums.d61_90 += row.outstanding;
      else sums.d90_plus += row.outstanding;
    }

    const total = r2(sums.d0_30 + sums.d31_60 + sums.d61_90 + sums.d90_plus);
    if (total <= 0) continue;
    result.push({
      code: customer.code,
      name: customer.name,
      d0_30: r2(sums.d0_30),
      d31_60: r2(sums.d31_60),
      d61_90: r2(sums.d61_90),
      d90_plus: r2(sums.d90_plus),
      total: total,
    });
  }

  result.sort((a, b) => b.total - a.total);
  const totals = {
    d0_30: r2(result.reduce((s, r) => s + r.d0_30, 0)),
    d31_60: r2(result.reduce((s, r) => s + r.d31_60, 0)),
    d61_90: r2(result.reduce((s, r) => s + r.d61_90, 0)),
    d90_plus: r2(result.reduce((s, r) => s + r.d90_plus, 0)),
    total: r2(result.reduce((s, r) => s + r.total, 0)),
  };
  return { as_of: stampDate, customers: result, totals: totals };
}

function profitByItem(start, end) {
  const db = load();
  const sold = {};

  for (const line of db.sale_lines) {
    const sale = db.sales.find(row => row.id === line.sale_id);
    if (!sale || sale.date < start || sale.date > end) continue;
    const item = db.items.find(row => row.id === line.item_id) || {};
    const entry = sold[item.code] || (sold[item.code] = {
      code: item.code, name: item.name, unit: item.unit, qty: 0, revenue: 0, cost: 0,
    });
    entry.qty += toNum(line.qty);
    entry.revenue += toNum(line.qty) * toNum(line.unit_price);
    entry.cost += toNum(line.cost);
  }

  for (const line of db.sale_return_lines) {
    const doc = db.sale_returns.find(row => row.id === line.return_id);
    if (!doc || doc.date < start || doc.date > end) continue;
    const item = db.items.find(row => row.id === line.item_id) || {};
    const entry = sold[item.code] || (sold[item.code] = {
      code: item.code, name: item.name || '', unit: item.unit || '', qty: 0, revenue: 0, cost: 0,
    });
    entry.qty -= toNum(line.qty);
    entry.revenue -= toNum(line.qty) * toNum(line.unit_price);
    entry.cost -= toNum(line.cost);
  }

  const rows = Object.keys(sold).map(key => {
    const row = sold[key];
    row.qty = r3(row.qty);
    row.revenue = r2(row.revenue);
    row.cost = r2(row.cost);
    row.profit = r2(row.revenue - row.cost);
    row.margin = row.revenue ? r2(row.profit / row.revenue * 100) : 0;
    return row;
  }).sort((a, b) => b.profit - a.profit);

  return {
    items: rows,
    total_revenue: r2(rows.reduce((s, r) => s + r.revenue, 0)),
    total_cost: r2(rows.reduce((s, r) => s + r.cost, 0)),
    total_profit: r2(rows.reduce((s, r) => s + r.profit, 0)),
  };
}

function profitByCustomer(start, end) {
  const db = load();
  const rows = {};

  for (const sale of db.sales) {
    if (sale.date < start || sale.date > end) continue;
    const person = db.customers.find(row => row.id === sale.customer_id) || {};
    const entry = rows[person.code] || (rows[person.code] = {
      code: person.code, name: person.name, invoices: 0, sales: 0, cost: 0,
    });
    entry.invoices += 1;
    entry.sales += toNum(sale.total);
    entry.cost += toNum(sale.total_cost);
  }

  for (const doc of db.sale_returns) {
    if (doc.date < start || doc.date > end) continue;
    const person = db.customers.find(row => row.id === doc.customer_id) || {};
    const entry = rows[person.code] || (rows[person.code] = {
      code: person.code, name: person.name || '', invoices: 0, sales: 0, cost: 0,
    });
    entry.sales -= toNum(doc.total);
    entry.cost -= toNum(doc.total_cost);
  }

  const list = Object.keys(rows).map(key => {
    const row = rows[key];
    row.sales = r2(row.sales);
    row.cost = r2(row.cost);
    row.profit = r2(row.sales - row.cost);
    row.margin = row.sales ? r2(row.profit / row.sales * 100) : 0;
    return row;
  }).sort((a, b) => b.profit - a.profit);

  return {
    customers: list,
    total_sales: r2(list.reduce((s, r) => s + r.sales, 0)),
    total_profit: r2(list.reduce((s, r) => s + r.profit, 0)),
  };
}

function salesByRep(start, end) {
  const db = load();
  const rows = {};

  for (const sale of db.sales) {
    if (sale.date < start || sale.date > end) continue;
    const rep = db.reps.find(row => row.id === sale.rep_id);
    const key = rep ? rep.code : '—';
    const entry = rows[key] || (rows[key] = {
      code: key, name: rep ? rep.name : 'من غير مندوب', invoices: 0, sales: 0, cost: 0,
    });
    entry.invoices += 1;
    entry.sales += toNum(sale.total);
    entry.cost += toNum(sale.total_cost);
  }

  const list = Object.keys(rows).map(key => {
    const row = rows[key];
    row.sales = r2(row.sales);
    row.cost = r2(row.cost);
    row.profit = r2(row.sales - row.cost);
    return row;
  }).sort((a, b) => b.sales - a.sales);

  return {
    reps: list,
    total_sales: r2(list.reduce((s, r) => s + r.sales, 0)),
    total_profit: r2(list.reduce((s, r) => s + r.profit, 0)),
  };
}

function cashFlow(months) {
  const db = load();
  const movements = moneyMovements();
  const byMonth = {};
  for (const row of movements) {
    const key = String(row.date).slice(0, 7);
    const entry = byMonth[key] || (byMonth[key] = { money_in: 0, money_out: 0 });
    entry.money_in += toNum(row.money_in);
    entry.money_out += toNum(row.money_out);
  }

  const allKeys = Object.keys(byMonth).sort();
  const keys = allKeys.slice(-Math.max(1, toNum(months) || 6));
  let balance = db.payment_accounts.reduce((sum, row) => sum + toNum(row.opening_balance), 0);
  for (const key of allKeys) {
    if (keys.indexOf(key) !== -1) break;
    balance += byMonth[key].money_in - byMonth[key].money_out;
  }

  const result = [];
  for (const key of keys) {
    const entry = byMonth[key];
    balance = balance + entry.money_in - entry.money_out;
    result.push({
      month: key,
      money_in: r2(entry.money_in),
      money_out: r2(entry.money_out),
      net: r2(entry.money_in - entry.money_out),
      balance: r2(balance),
    });
  }

  return { months: result, closing_balance: r2(balance) };
}

function partnerCommission(month) {
  const settings = load().settings;
  const percent = toNum(settings.partner_percent) || 20;
  const name = settings.partner_name || 'الشريك';
  const summary = reportMonth(month);
  const profit = toNum(summary.net_profit);
  const commission = r2(profit * percent / 100);

  return {
    month: month,
    partner: name,
    percent: percent,
    net_profit: r2(profit),
    commission: commission,
    his_share: r2(profit - commission),
    basis: {
      sales: summary.sales_total,
      cost: summary.sales_cost,
      expenses: summary.expenses_total,
      operating: summary.operating_total,
      damage: summary.damage_cost,
    },
  };
}

// ============================================================
// المرتجعات والهالك (زي returns.py و damages.py)
// ============================================================
function returnedQty(saleLineId) {
  return r3(load().sale_return_lines
    .filter(row => row.sale_line_id === saleLineId)
    .reduce((sum, row) => sum + toNum(row.qty), 0));
}

function returnedQtyPurchase(purchaseLineId) {
  return r3(load().purchase_return_lines
    .filter(row => row.purchase_line_id === purchaseLineId)
    .reduce((sum, row) => sum + toNum(row.qty), 0));
}

function returnableSale(saleId) {
  const sale = getSale(saleId);
  for (const line of sale.lines) {
    const returned = returnedQty(line.id);
    line.returned_qty = returned;
    line.returnable_qty = r3(toNum(line.qty) - returned);
  }
  return sale;
}

function restoreToBatches(saleLineId, qty, alreadyReturned) {
  const db = load();
  const uses = db.batch_uses
    .filter(row => row.sale_line_id === saleLineId)
    .map(row => {
      const batch = db.batches.find(b => b.id === row.batch_id) || {};
      return { batch_id: row.batch_id, qty: toNum(row.qty), unit_cost: toNum(row.unit_cost),
        date: batch.date || '', id: batch.id || 0 };
    })
    .sort((a, b) => (a.date === b.date ? a.id - b.id : (a.date < b.date ? -1 : 1)));

  let skip = alreadyReturned;
  let remaining = qty;
  let cost = 0;

  for (let index = uses.length - 1; index >= 0; index--) {
    const use = uses[index];
    let takeable = use.qty;
    if (skip > EPS) {
      const taken = Math.min(skip, takeable);
      skip -= taken;
      takeable -= taken;
    }
    if (takeable <= EPS || remaining <= EPS) continue;
    const take = Math.min(remaining, takeable);
    const batch = db.batches.find(b => b.id === use.batch_id);
    if (batch) batch.qty_remaining = toNum(batch.qty_remaining) + take;
    cost += take * use.unit_cost;
    remaining -= take;
  }

  if (remaining > EPS) {
    fail('مش قادر أرجّع ' + remaining.toFixed(3) + ' للباتشات — البند ده اتسحب من غير باتشات');
  }
  return r4(cost);
}

function nextDocNumber(table, prefix, date) {
  const year = String(date || '').slice(0, 4);
  const head = prefix + '-' + year + '-';
  const count = load()[table].filter(row => String(row.number).indexOf(head) === 0).length;
  return head + String(count + 1).padStart(4, '0');
}

function addSaleReturn(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ المرتجع مطلوب (زي 2026-12-13)');
  const saleId = Number(body.sale_id || 0);
  if (!saleId) fail('اختار الفاتورة اللي بترجع منها');

  const sale = returnableSale(saleId);
  const method = checkMethod(body.method || 'نقدي');

  const prepared = [];
  let total = 0;
  for (const line of body.lines || []) {
    const qty = toNum(line.qty);
    if (qty <= 0) continue;
    const saleLine = sale.lines.find(item => Number(item.id) === Number(line.sale_line_id));
    if (!saleLine) fail('البند المطلوب مش في الفاتورة دي');
    if (qty > toNum(saleLine.returnable_qty) + EPS) {
      fail('الكمية اللي بترجع من «' + saleLine.item_name + '» أكبر من المتبقي (' +
        toNum(saleLine.returnable_qty).toFixed(3) + ')');
    }
    prepared.push({ sale_line: saleLine, qty: qty });
    total += qty * toNum(saleLine.unit_price);
  }
  if (!prepared.length) fail('المرتجع مفيهوش أي كمية');

  total = r2(total);
  const refund = toNum(body.refund_amount);
  if (refund < 0) fail('المبلغ اللي اترد مش ممكن يكون بالسالب');
  if (refund > total + 0.009) {
    fail('المبلغ اللي اترد (' + refund.toFixed(2) + ') أكبر من قيمة المرتجع (' + total.toFixed(2) + ')');
  }
  if (refund > 0) {
    const account = moneyBalances().find(row => row.method === method);
    if (refund > toNum(account.balance) + 0.009) {
      fail('الرصيد في «' + method + '» مش كفاية للرد: متاح ' + toNum(account.balance).toFixed(2) + ' ج.م');
    }
  }

  const doc = insert('sale_returns', {
    number: nextDocNumber('sale_returns', 'SR', date),
    date: date,
    sale_id: saleId,
    customer_id: sale.customer_id,
    total: total,
    total_cost: 0,
    refund_amount: refund,
    method: method,
    notes: body.notes || null,
    created_at: stamp(),
  });

  let totalCost = 0;
  for (const item of prepared) {
    const saleLine = item.sale_line;
    const factor = toNum(saleLine.factor) || 1;
    const cost = restoreToBatches(saleLine.id, item.qty * factor, toNum(saleLine.returned_qty));
    insert('sale_return_lines', {
      return_id: doc.id,
      sale_line_id: saleLine.id,
      item_id: saleLine.item_id,
      qty: item.qty,
      unit_price: toNum(saleLine.unit_price),
      cost: cost,
    });
    totalCost += cost;
  }
  doc.total_cost = r4(totalCost);
  save();
  return getSaleReturn(doc.id);
}

function getSaleReturn(returnId) {
  const db = load();
  const doc = db.sale_returns.find(row => row.id === Number(returnId));
  if (!doc) fail('مفيش مرتجع بيع بالرقم ' + returnId);
  const customer = db.customers.find(c => c.id === doc.customer_id) || {};
  const sale = db.sales.find(s => s.id === doc.sale_id) || {};

  const result = Object.assign({}, doc, {
    customer_code: customer.code || '',
    customer_name: customer.name || '',
    sale_number: sale.number || '',
  });
  result.lines = db.sale_return_lines
    .filter(line => line.return_id === doc.id)
    .map(line => {
      const item = db.items.find(row => row.id === line.item_id) || {};
      return Object.assign({}, line, {
        item_code: item.code || '', item_name: item.name || '', item_unit: item.unit || '',
      });
    });
  result.refund_due = r2(toNum(doc.total) - toNum(doc.refund_amount));
  return result;
}

function listSaleReturns(start, end) {
  const db = load();
  return db.sale_returns
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(row => {
      const customer = db.customers.find(c => c.id === row.customer_id) || {};
      const sale = db.sales.find(s => s.id === row.sale_id) || {};
      return Object.assign({}, row, {
        customer_code: customer.code || '',
        customer_name: customer.name || '',
        sale_number: sale.number || '',
      });
    });
}

function returnablePurchase(purchaseId) {
  const purchase = getPurchase(purchaseId);
  for (const line of purchase.lines) {
    const returned = returnedQtyPurchase(line.id);
    line.returned_qty = returned;
    line.returnable_qty = r3(toNum(line.qty) - returned);
    line.qty_remaining = r3(toNum(line.qty_remaining));
    line.max_qty = r3(Math.min(line.returnable_qty, line.qty_remaining));
  }
  return purchase;
}

function addPurchaseReturn(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ المرتجع مطلوب (زي 2026-12-13)');
  const purchaseId = Number(body.purchase_id || 0);
  if (!purchaseId) fail('اختار فاتورة الشراء اللي بترجع منها');

  const purchase = returnablePurchase(purchaseId);
  const method = checkMethod(body.method || 'نقدي');

  const prepared = [];
  let total = 0;
  for (const line of body.lines || []) {
    const qty = toNum(line.qty);
    if (qty <= 0) continue;
    const purchaseLine = purchase.lines.find(item => Number(item.id) === Number(line.purchase_line_id));
    if (!purchaseLine) fail('البند المطلوب مش في فاتورة الشراء دي');
    if (qty > toNum(purchaseLine.max_qty) + EPS) {
      fail('الكمية اللي بترجع من «' + purchaseLine.item_name + '» أكبر من المتاح (' +
        toNum(purchaseLine.max_qty).toFixed(3) + ')');
    }
    prepared.push({ purchase_line: purchaseLine, qty: qty });
    total += qty * toNum(purchaseLine.unit_price);
  }
  if (!prepared.length) fail('المرتجع مفيهوش أي كمية');

  total = r2(total);
  const received = toNum(body.received_amount);
  if (received < 0) fail('المبلغ اللي رجع مش ممكن يكون بالسالب');
  if (received > total + 0.009) {
    fail('المبلغ اللي رجع (' + received.toFixed(2) + ') أكبر من قيمة المرتجع (' + total.toFixed(2) + ')');
  }

  const doc = insert('purchase_returns', {
    number: nextDocNumber('purchase_returns', 'PR', date),
    date: date,
    purchase_id: purchaseId,
    supplier_id: purchase.supplier_id,
    total: total,
    total_cost: 0,
    received_amount: received,
    method: method,
    notes: body.notes || null,
    created_at: stamp(),
  });

  let totalCost = 0;
  for (const item of prepared) {
    const purchaseLine = item.purchase_line;
    const batch = db.batches.find(row => row.purchase_line_id === purchaseLine.id);
    if (!batch) fail('مفيش باتش للبند «' + purchaseLine.item_name + '»');
    batch.qty_remaining = toNum(batch.qty_remaining) - item.qty;
    const cost = r4(item.qty * toNum(batch.unit_cost));
    insert('purchase_return_lines', {
      return_id: doc.id,
      purchase_line_id: purchaseLine.id,
      item_id: purchaseLine.item_id,
      qty: item.qty,
      unit_price: toNum(purchaseLine.unit_price),
      cost: cost,
    });
    totalCost += cost;
  }
  doc.total_cost = r4(totalCost);
  save();
  return getPurchaseReturn(doc.id);
}

function getPurchaseReturn(returnId) {
  const db = load();
  const doc = db.purchase_returns.find(row => row.id === Number(returnId));
  if (!doc) fail('مفيش مرتجع شراء بالرقم ' + returnId);
  const supplier = db.suppliers.find(s => s.id === doc.supplier_id) || {};
  const purchase = db.purchases.find(p => p.id === doc.purchase_id) || {};

  const result = Object.assign({}, doc, {
    supplier_code: supplier.code || '',
    supplier_name: supplier.name || '',
    purchase_number: purchase.number || '',
  });
  result.lines = db.purchase_return_lines
    .filter(line => line.return_id === doc.id)
    .map(line => {
      const item = db.items.find(row => row.id === line.item_id) || {};
      return Object.assign({}, line, {
        item_code: item.code || '', item_name: item.name || '', item_unit: item.unit || '',
      });
    });
  result.refund_due = r2(toNum(doc.total) - toNum(doc.received_amount));
  return result;
}

function listPurchaseReturns(start, end) {
  const db = load();
  return db.purchase_returns
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(row => {
      const supplier = db.suppliers.find(s => s.id === row.supplier_id) || {};
      const purchase = db.purchases.find(p => p.id === row.purchase_id) || {};
      return Object.assign({}, row, {
        supplier_code: supplier.code || '',
        supplier_name: supplier.name || '',
        purchase_number: purchase.number || '',
      });
    });
}

// ---------- الهالك ----------
function addDamage(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ الهالك مطلوب (زي 2026-12-13)');

  const item = getItem(body.item || '');
  const qty = toNum(body.qty);
  if (qty <= 0) fail('كمية الهالك لازم تكون أكبر من صفر');

  const batchNo = String(body.batch || '').trim();
  if (!batchNo) fail('اختار الباتش اللي البضاعة طلعت منه');

  const batch = db.batches.find(row => row.batch_no === batchNo && row.item_id === item.id);
  if (!batch) fail('مفيش باتش «' + batchNo + '» للصنف ' + item.code);
  if (toNum(batch.qty_remaining) + EPS < qty) {
    fail('الباقي في الباتش «' + batchNo + '» ' + toNum(batch.qty_remaining).toFixed(3) +
      ' بس، مش كفاية لـ ' + qty.toFixed(3));
  }

  const unitCost = r4(batch.unit_cost);
  const cost = r2(qty * unitCost);
  batch.qty_remaining = toNum(batch.qty_remaining) - qty;

  const damage = insert('damages', {
    number: nextDocNumber('damages', 'T', date),
    date: date,
    item_id: item.id,
    batch_id: batch.id,
    qty: qty,
    unit_cost: unitCost,
    cost: cost,
    reason: String(body.reason || '').trim() || 'تلف',
    note: body.note || null,
    created_at: stamp(),
  });
  save();

  return Object.assign({}, damage, {
    item_code: item.code, item_name: item.name, item_unit: item.unit, batch_no: batchNo,
  });
}

function listDamages(start, end) {
  const db = load();
  return db.damages
    .filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(row => {
      const item = db.items.find(i => i.id === row.item_id) || {};
      const batch = db.batches.find(b => b.id === row.batch_id) || {};
      return Object.assign({}, row, {
        item_code: item.code || '', item_name: item.name || '', batch_no: batch.batch_no || '',
      });
    });
}

// ============================================================
// عروض الأسعار وأوامر الشراء (زي quotations.py و orders.py)
// ============================================================
function createQuotation(body) {
  const db = load();
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ العرض مطلوب (زي 2026-12-13)');
  const customer = getCustomer(body.customer || '');

  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) fail('العرض مفيهوش أي بند');

  const prepared = [];
  let total = 0;
  for (const line of lines) {
    const item = getItem(line.item || '');
    const qty = toNum(line.qty);
    const unitPrice = toNum(line.unit_price);
    if (qty <= 0) fail('كمية البند «' + item.code + '» لازم تكون أكبر من صفر');
    if (unitPrice <= 0) fail('سعر البند «' + item.code + '» لازم يكون أكبر من صفر');
    const unitName = String(line.unit || item.unit || '').trim();
    prepared.push({
      item: item, qty: qty, unit_price: unitPrice, unit: unitName,
      factor: factorFor(item, unitName),
    });
    total += qty * unitPrice;
  }

  const doc = insert('quotations', {
    number: String(body.number || '').trim() || nextDocNumber('quotations', 'Q', date),
    date: date,
    customer_id: customer.id,
    valid_until: body.valid_until || null,
    status: 'open',
    total: r2(total),
    notes: body.notes || null,
    sale_id: null,
    created_at: stamp(),
  });
  for (const line of prepared) {
    insert('quotation_lines', {
      quotation_id: doc.id,
      item_id: line.item.id,
      qty: line.qty,
      unit: line.unit,
      factor: line.factor,
      unit_price: line.unit_price,
    });
  }
  save();
  return getQuotation(doc.id);
}

function getQuotation(quotationId) {
  const db = load();
  const doc = db.quotations.find(row => row.id === Number(quotationId));
  if (!doc) fail('مفيش عرض سعر بالرقم ' + quotationId);
  const customer = db.customers.find(c => c.id === doc.customer_id) || {};
  const result = Object.assign({}, doc, {
    customer_code: customer.code || '', customer_name: customer.name || '',
  });
  result.lines = db.quotation_lines
    .filter(line => line.quotation_id === doc.id)
    .map(line => {
      const item = db.items.find(row => row.id === line.item_id) || {};
      return Object.assign({}, line, {
        item_code: item.code || '', item_name: item.name || '',
        item_unit: line.unit || item.unit || '',
      });
    });
  return result;
}

function listQuotations(status, start, end) {
  const db = load();
  return db.quotations
    .filter(row => (!status || row.status === status) &&
      (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(row => {
      const customer = db.customers.find(c => c.id === row.customer_id) || {};
      return Object.assign({}, row, {
        customer_code: customer.code || '', customer_name: customer.name || '',
      });
    });
}

function cancelQuotation(quotationId) {
  const doc = getQuotation(quotationId);
  if (doc.status === 'converted') fail('العرض ده اتحول فاتورة بالفعل — مينفعش يتلغي');
  const db = load();
  const stored = db.quotations.find(row => row.id === Number(quotationId));
  stored.status = 'cancelled';
  save();
  return getQuotation(quotationId);
}

function convertQuotation(body) {
  const quotation = getQuotation(Number(body.id || 0));
  if (quotation.status === 'converted') fail('العرض ده اتحول فاتورة بالفعل');
  if (quotation.status === 'cancelled') fail('العرض ده ملغي');

  const sale = createSale({
    date: body.date || quotation.date,
    customer: quotation.customer_code,
    lines: quotation.lines.map(line => ({
      item: line.item_code, qty: line.qty, unit_price: line.unit_price,
    })),
    paid_amount: body.paid_amount || 0,
    method: body.method || 'نقدي',
    discount: body.discount || 0,
    shipping: body.shipping || 0,
    notes: body.notes || ('من عرض سعر ' + quotation.number),
    rep: body.rep,
  });

  const stored = load().quotations.find(row => row.id === quotation.id);
  stored.status = 'converted';
  stored.sale_id = sale.id;
  save();
  return sale;
}

function createPurchaseOrder(body) {
  const date = String(body.date || '').trim();
  if (!date) fail('تاريخ الأمر مطلوب (زي 2026-12-13)');
  const supplier = getSupplier(body.supplier || '');

  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) fail('الأمر مفيهوش أي بند');

  const prepared = [];
  let total = 0;
  for (const line of lines) {
    const item = getItem(line.item || '');
    const qty = toNum(line.qty);
    const unitPrice = toNum(line.unit_price);
    if (qty <= 0) fail('كمية البند «' + item.code + '» لازم تكون أكبر من صفر');
    if (unitPrice <= 0) fail('سعر البند «' + item.code + '» لازم يكون أكبر من صفر');
    prepared.push({
      item: item, qty: qty, unit_price: unitPrice,
      sacks: line.sacks === null || line.sacks === undefined || line.sacks === '' ? null : toNum(line.sacks),
      expiry: line.expiry || null,
    });
    total += qty * unitPrice;
  }

  const doc = insert('purchase_orders', {
    number: String(body.number || '').trim() || nextDocNumber('purchase_orders', 'PO', date),
    date: date,
    supplier_id: supplier.id,
    status: 'open',
    total: r2(total),
    notes: body.notes || null,
    purchase_id: null,
    created_at: stamp(),
  });
  for (const line of prepared) {
    insert('purchase_order_lines', {
      order_id: doc.id,
      item_id: line.item.id,
      qty: line.qty,
      unit_price: line.unit_price,
      sacks: line.sacks,
      expiry: line.expiry,
    });
  }
  save();
  return getPurchaseOrder(doc.id);
}

function getPurchaseOrder(orderId) {
  const db = load();
  const doc = db.purchase_orders.find(row => row.id === Number(orderId));
  if (!doc) fail('مفيش أمر شراء بالرقم ' + orderId);
  const supplier = db.suppliers.find(s => s.id === doc.supplier_id) || {};
  const result = Object.assign({}, doc, {
    supplier_code: supplier.code || '', supplier_name: supplier.name || '',
  });
  result.lines = db.purchase_order_lines
    .filter(line => line.order_id === doc.id)
    .map(line => {
      const item = db.items.find(row => row.id === line.item_id) || {};
      return Object.assign({}, line, {
        item_code: item.code || '', item_name: item.name || '', item_unit: item.unit || '',
      });
    });
  return result;
}

function listPurchaseOrders(status, start, end) {
  const db = load();
  return db.purchase_orders
    .filter(row => (!status || row.status === status) &&
      (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1)))
    .map(row => {
      const supplier = db.suppliers.find(s => s.id === row.supplier_id) || {};
      return Object.assign({}, row, {
        supplier_code: supplier.code || '', supplier_name: supplier.name || '',
      });
    });
}

function cancelPurchaseOrder(orderId) {
  const doc = getPurchaseOrder(orderId);
  if (doc.status === 'converted') fail('الأمر ده اتحول فاتورة شراء بالفعل — مينفعش يتلغي');
  const stored = load().purchase_orders.find(row => row.id === Number(orderId));
  stored.status = 'cancelled';
  save();
  return getPurchaseOrder(orderId);
}

function convertPurchaseOrder(body) {
  const order = getPurchaseOrder(Number(body.id || 0));
  if (order.status === 'converted') fail('الأمر ده اتحول فاتورة شراء بالفعل');
  if (order.status === 'cancelled') fail('الأمر ده ملغي');

  const purchase = createPurchase({
    date: body.date || order.date,
    supplier: order.supplier_code,
    lines: order.lines.map(line => ({
      item: line.item_code, qty: line.qty, unit_price: line.unit_price,
      sacks: line.sacks, expiry: line.expiry,
    })),
    paid_amount: body.paid_amount || 0,
    method: body.method || 'نقدي',
    shipping: body.shipping || 0,
    packaging: body.packaging || 0,
    other_costs: body.other_costs || 0,
    notes: body.notes || ('من أمر شراء ' + order.number),
  });

  const stored = load().purchase_orders.find(row => row.id === order.id);
  stored.status = 'converted';
  stored.purchase_id = purchase.id;
  save();
  return purchase;
}

// ============================================================
// التطبيقات والشاشات (زي apps.py)
// ============================================================
const APPS = [
  { key: 'dashboard', name: 'اللوحة', icon: '🏠', order: 10, screens: [['اللوحة', 'dashboard']] },
  { key: 'items', name: 'الأصناف', icon: '📦', order: 20, screens: [['الأصناف', 'items']] },
  { key: 'people', name: 'العملاء والموردون', icon: '👥', order: 30, screens: [['العملاء والموردون', 'people']] },
  { key: 'sales', name: 'المبيعات', icon: '🧾', order: 40, screens: [['فاتورة بيع', 'sale'], ['العروض والأوامر', 'docs'], ['الفواتير', 'invoices'], ['المرتجعات والتالف', 'returns']] },
  { key: 'purchases', name: 'المشتريات', icon: '🚚', order: 50, screens: [['قرّر شراءك', 'decide'], ['عروض الموردين', 'quotes'], ['فاتورة شراء', 'purchase']] },
  { key: 'inventory', name: 'المخزن', icon: '🏬', order: 60, screens: [['المخزن', 'warehouse']] },
  { key: 'treasury', name: 'الخزينة والفلوس', icon: '💰', order: 70, screens: [['التحصيل والفلوس', 'money']] },
  { key: 'reports', name: 'التقارير', icon: '📊', order: 80, screens: [['التقارير', 'reports']] },
  { key: 'reps', name: 'المندوبين', icon: '🧑‍💼', order: 75, screens: [['المندوبين', 'reps']] },
  { key: 'users', name: 'المستخدمون', icon: '🔒', order: 85, screens: [['المستخدمون', 'users']] },
  { key: 'companies', name: 'الشركات', icon: '🏢', order: 87, screens: [['الشركات', 'companies']] },
  { key: 'files', name: 'الملفات والاستيراد', icon: '📎', order: 65, screens: [['الملفات والاستيراد', 'files']] },
  { key: 'settings', name: 'الإعدادات', icon: '⚙️', order: 90, screens: [['الإعدادات', 'settings']] },
];

function appsJson() {
  const apps = APPS.slice().sort((a, b) => a.order - b.order).map(app => ({
    key: app.key,
    name: app.name,
    icon: app.icon,
    order: app.order,
    enabled: true,
    screens: app.screens.map(pair => ({ title: pair[0], key: pair[1] })),
  }));
  const screens = [];
  for (const app of apps) {
    for (const screen of app.screens) {
      screens.push({ title: screen.title, key: screen.key, app: app.key });
    }
  }
  return { apps: apps, screens: screens };
}

// ============================================================
// النسخ الاحتياطي: تصدير/استيراد ملف
// ============================================================
window.CremizaData = {
  dump() {
    return JSON.stringify(load(), null, 2);
  },
  load(text) {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      fail('الملف ده مش نسخة احتياطية من كريميزا.');
    }
    DB = parsed;
    const fresh = blank();
    for (const key in fresh) {
      if (!(key in DB)) DB[key] = fresh[key];
    }
    save();
    return true;
  },
  reset() {
    DB = blank();
    save();
  },
  info() {
    const db = load();
    let bytes = 0;
    try {
      bytes = (window.localStorage.getItem(storageKey()) || '').length;
    } catch (error) {
      bytes = 0;
    }
    return {
      items: db.items.length,
      customers: db.customers.length,
      suppliers: db.suppliers.length,
      sales: db.sales.length,
      purchases: db.purchases.length,
      batches: db.batches.length,
      bytes: bytes,
    };
  },
};

// ============================================================
// المسارات — نفس عناوين api.py
// ============================================================
const ROUTES = {
  'GET /health': () => ({ status: 'ok' }),

  'GET /items': () => listItems(),
  'GET /items/get': q => getItem(q.code || ''),
  'POST /items': body => addItem(body),
  'POST /items/import': body => importItems(body),
  'POST /invoices/import': body => importInvoices(body),
  'GET /export': q => exportData(q.kind),
  'GET /export/reports': () => exportReports(),
  'GET /attachments': () => listAttachments(),
  'POST /attachments': body => addAttachmentMeta(body),
  'POST /attachments/remove': body => removeAttachmentMeta(body.id),
  'POST /items/update': body => {
    const code = body.code;
    const changes = Object.assign({}, body);
    delete changes.code;
    return updateItem(code, changes);
  },

  'GET /supplier-quotes': () => listSupplierQuotes(),
  'POST /supplier-quotes': body => createSupplierQuote(body),
  'POST /supplier-quotes/delete': body => deleteSupplierQuote(Number(body.id || 0)),
  'GET /export/supplier-quotes': q => supplierQuotesExport(q.supplier),
  'GET /export/supplier-quotes-all': () => supplierQuotesExportAll(),
  'POST /supplier-quotes/import': body => importSupplierQuotes(body),

  'GET /customers': () => listCustomers(),
  'POST /customers': body => addCustomer(body),
  'GET /suppliers': () => listSuppliers(),
  'POST /suppliers': body => addSupplier(body),

  'GET /purchases': q => listPurchases(q.start, q.end),
  'GET /purchases/get': q => getPurchase(Number(q.id || 0)),
  'POST /purchases': body => createPurchase(body),

  'GET /sales': q => listSales(q.start, q.end),
  'GET /sales/get': q => getSale(Number(q.id || 0)),
  'POST /sales': body => createSale(body),

  'GET /quotations': q => listQuotations(q.status, q.start, q.end),
  'GET /quotations/get': q => getQuotation(Number(q.id || 0)),
  'POST /quotations': body => createQuotation(body),
  'POST /quotations/cancel': body => cancelQuotation(Number(body.id || 0)),
  'POST /quotations/convert': body => convertQuotation(body),
  'GET /purchase-orders': q => listPurchaseOrders(q.status, q.start, q.end),
  'GET /purchase-orders/get': q => getPurchaseOrder(Number(q.id || 0)),
  'POST /purchase-orders': body => createPurchaseOrder(body),
  'POST /purchase-orders/cancel': body => cancelPurchaseOrder(Number(body.id || 0)),
  'POST /purchase-orders/convert': body => convertPurchaseOrder(body),

  'GET /sales/returnable': q => returnableSale(Number(q.id || 0)),
  'GET /sale-returns': q => listSaleReturns(q.start, q.end),
  'GET /sale-returns/get': q => getSaleReturn(Number(q.id || 0)),
  'POST /sale-returns': body => addSaleReturn(body),
  'GET /purchases/returnable': q => returnablePurchase(Number(q.id || 0)),
  'GET /purchase-returns': q => listPurchaseReturns(q.start, q.end),
  'GET /purchase-returns/get': q => getPurchaseReturn(Number(q.id || 0)),
  'POST /purchase-returns': body => addPurchaseReturn(body),
  'GET /damages': q => listDamages(q.start, q.end),
  'POST /damages': body => addDamage(body),

  'GET /stock': () => stockRows(),
  'GET /stock/batches': q => stockBatches(q.item),
  'GET /stock-counts': () => listStockCounts(),
  'POST /stock-counts': body => addStockCount(body),

  'GET /locations': () => listLocations(),
  'POST /locations': body => addLocation(body.name),
  'GET /stock-transfers': () => listTransfers(),
  'POST /stock-transfers': body => transferStock(body),

  'GET /reports/balances': q => reportBalances(q.until),
  'GET /reports/cash': q => reportCash(q.until),
  'GET /reports/stock-value': () => reportStockValue(),
  'GET /reports/month': q => reportMonth(q.month || ''),
  'GET /reports/day': q => reportDay(q.date || ''),

  'GET /settings': () => load().settings,
  'POST /settings': body => {
    const db = load();
    for (const key in body) db.settings[key] = String(body[key]);
    save();
    return db.settings;
  },

  'GET /units': () => {
    const db = load();
    const units = db.units.slice().sort((a, b) =>
      (a.position - b.position) || String(a.name).localeCompare(String(b.name)));
    return { units: units, names: units.filter(row => row.active).map(row => row.name) };
  },

  'GET /reps': () => load().reps.slice(),
  'POST /reps': body => {
    const db = load();
    const name = String(body.name || '').trim();
    if (!name) fail('اسم المندوب مطلوب');
    const numbers = db.reps.map(row => Number(String(row.code || '').replace('R-', '')) || 0);
    const code = String(body.code || '').trim().toUpperCase() ||
      ('R-' + String((numbers.length ? Math.max.apply(null, numbers) : 0) + 1).padStart(2, '0'));
    if (db.reps.some(row => row.code === code)) fail('كود المندوب «' + code + '» مستخدم بالفعل');
    insert('reps', {
      code: code, name: name, phone: body.phone || null, active: 1, created_at: stamp(),
    });
    save();
    return db.reps[db.reps.length - 1];
  },
  'POST /reps/toggle': body => {
    const db = load();
    const rep = db.reps.find(row => row.code === body.code || row.id === Number(body.code));
    if (!rep) fail('مفيش مندوب بالكود «' + body.code + '»');
    rep.active = rep.active ? 0 : 1;
    save();
    return rep;
  },

  'GET /users/state': () => usersJson(),
  'POST /users/pin': body => {
    const pin = String(body.pin || '').trim();
    if (pin.length < 4) fail('الكود لازم يكون 4 أرقام على الأقل');
    const state = readUsers();
    state.pin = hashPin(pin);
    writeUsers(state);
    return usersJson();
  },
  'POST /users/pin/clear': body => {
    const state = readUsers();
    if (state.pin && hashPin(body.pin) !== state.pin) fail('الكود الحالي مش صح');
    state.pin = '';
    writeUsers(state);
    return usersJson();
  },
  'POST /users/add': body => {
    const name = String(body.name || '').trim();
    if (!name) fail('الاسم مطلوب');
    const state = readUsers();
    if (state.names.indexOf(name) === -1) state.names.push(name);
    if (!state.current) state.current = name;
    writeUsers(state);
    return usersJson();
  },
  'POST /users/current': body => {
    const state = readUsers();
    const name = String(body.name || '').trim();
    if (name && state.names.indexOf(name) === -1) state.names.push(name);
    state.current = name;
    writeUsers(state);
    return usersJson();
  },
  'POST /users/remove': body => {
    const state = readUsers();
    state.names = state.names.filter(name => name !== String(body.name || '').trim());
    if (state.current === String(body.name || '').trim()) state.current = '';
    writeUsers(state);
    return usersJson();
  },

  'POST /money/opening': body => {
    const db = load();
    const values = body && body.opening ? body.opening : body;
    for (const method in values) {
      checkMethod(method);
      const account = db.payment_accounts.find(row => row.method === method);
      if (!account) fail('طريقة الدفع «' + method + '» مش موجودة');
      const amount = Number(values[method]);
      if (!Number.isFinite(amount)) fail('رصيد «' + method + '» مش رقم');
      account.opening_balance = r2(amount);
    }
    save();
    return { accounts: moneyBalances(), total: r2(moneyBalances().reduce((sum, row) => sum + toNum(row.balance), 0)) };
  },

  'GET /money': q => ({
    accounts: moneyBalances(q.until),
    movements: moneyMovements().filter(row =>
      (!q.start || row.date >= q.start) && (!q.end || row.date <= q.end)),
  }),

  'GET /collections': q => listCollections(q.start, q.end),
  'POST /collections': body => addCollection(body),
  'GET /supplier-payments': q => listSupplierPayments(q.start, q.end),
  'POST /supplier-payments': body => addSupplierPayment(body),
  'GET /expenses': q => listExpenses(q.start, q.end),
  'POST /expenses': body => addExpense(body),
  'GET /operating-costs': () => listOperatingCosts(),
  'POST /operating-costs': body => setOperatingCost(body.month, body),
  'POST /transfers': body => transferMoney(body),

  'GET /analysis/statement': q => customerStatement(q.customer),
  'GET /analysis/supplier-statement': q => supplierStatement(q.supplier),
  'GET /analysis/aged-debts': q => agedDebts(q.as_of),
  'GET /analysis/supplier-prices': q => supplierPriceComparison({ flag_percent: q.flag_percent }),
  'GET /analysis/item-prices': q => itemPrices(q.item),
  'GET /analysis/offers': () => purchaseOffers(),
  'GET /analysis/profit-by-item': q => profitByItem.apply(null, analysisRange(q.month || '')),
  'GET /analysis/profit-by-customer': q => profitByCustomer.apply(null, analysisRange(q.month || '')),
  'GET /analysis/sales-by-rep': q => salesByRep.apply(null, analysisRange(q.month || '')),
  'GET /analysis/cash-flow': q => cashFlow(q.months),
  'GET /analysis/partner': q => partnerCommission(q.month || ''),

  'GET /companies': () => companyJson(),
  'POST /companies': body => createCompany(body.name, body.currency),
  'POST /companies/switch': body => switchCompany(body.id),
  'POST /companies/update': body => updateCompany(body.id, body.name, body.currency),

  'GET /me': () => ({ login_required: false, user: null }),
  'POST /login': () => ({ login_required: false, user: null }),
  'POST /logout': () => ({ logged_out: true }),

  'GET /apps': () => appsJson(),
};

// ============================================================
// الباب اللي الشاشات بتكلم منه
// ============================================================
const API = {
  async request(method, path, options = {}) {
    const query = {};
    if (options.params) {
      for (const key in options.params) {
        const value = options.params[key];
        if (value !== undefined && value !== null && value !== '') query[key] = value;
      }
    }

    const route = ROUTES[method + ' ' + path];
    if (!route) throw new Error('المسار «' + path + '» مش موجود في النسخة دي');

    // GET: البارامترات هي اللي بتوصل للدالة، و POST: الـ body
    const payload = method === 'GET' ? query : (options.body || {});
    const result = route(payload, query);
    if (result === undefined || result === null) return result;
    return JSON.parse(JSON.stringify(result));
  },

  get(path, params) {
    return this.request('GET', path, { params: params });
  },

  post(path, body) {
    return this.request('POST', path, { body: body });
  },
};

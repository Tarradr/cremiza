/*
  ui.js — أدوات صغيرة بتستخدمها كل الشاشات.

  هنا بس: تنسيق الأرقام والتواريخ، وبناء الجداول، والكروت، ورسالة قصيرة.
  مفيش أي كلام عن الشغل نفسه (بيع وشراء...) — ده في ملفات الشاشات.
*/

// ---------- نصوص ----------
// بنلف أي نص جاي من البيانات قبل ما نحطه في HTML، عشان علامة زي " أو < متكسرش الصفحة
function esc(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- أرقام ----------
// عملة الشركة المفتوحة — بتيجي من الإعدادات، مش مكتوبة في الكود
let CURRENCY = 'ج.م';

function setCurrency(value) {
  CURRENCY = String(value || '').trim() || 'ج.م';
}

// فلوس: منزلتين عشريتين وفاصل آلاف: 12,450.00
function money(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// كميات: لحد 3 منازل، ومن غير أصفار زيادة: 25 / 12.5
function qty(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { maximumFractionDigits: 3 });
}

// رقم جوه الصفحة العربية: بنعزله عشان يترتب صح
function num(value, kind) {
  const text = kind === 'qty' ? qty(value) : money(value);
  return '<span class="num">' + text + '</span>';
}

// رقم ملون: أخضر لو موجب وأحمر لو سالب.
// الاتجاه مقفول عشان السالب يطلع في أول الرقم مش في آخره.
function signed(value, kind) {
  const n = Number(value) || 0;
  const cls = n < 0 ? 'neg' : (n > 0 ? 'pos' : 'muted');
  return '<span class="num ' + cls + '">' + (kind === 'qty' ? qty(n) : money(n)) + '</span>';
}

// فلوس ومعاها الجنيه
function egp(value) {
  return num(value) + ' <span class="muted">' + esc(CURRENCY) + '</span>';
}

// ---------- تواريخ ----------
// تاريخ النهارده في جهاز المستخدم بالشكل 2026-12-13
function today() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + month + '-' + day;
}

// الشهر الحالي بالشكل 2026-12
function thisMonth() {
  return today().slice(0, 7);
}

// تاريخ بالعربي للعرض في العنوان: 13 ديسمبر 2026
function longDate(iso) {
  if (!iso) return '';
  const parts = String(iso).split('-').map(Number);
  if (parts.length !== 3) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      day: 'numeric', month: 'long', year: 'numeric',
    }).format(d);
  } catch (e) {
    return iso;
  }
}

// اسم شهر بالعربي: 2026-12 -> ديسمبر 2026
function monthName(month) {
  if (!month) return '';
  return longDate(month + '-01').replace(/^\d+\s*/, '');
}

// ---------- قطع الصفحة ----------
// كارت: عنوان + محتوى
function card(title, body, hint) {
  return (
    '<section class="card">' +
      '<div class="card-head"><h2>' + esc(title) + '</h2>' +
      (hint ? '<span class="hint">' + esc(hint) + '</span>' : '') +
      '</div>' + body +
    '</section>'
  );
}

// رقم كبير فوق
function kpi(label, value, hint, extraClass) {
  return (
    '<div class="kpi ' + (extraClass || '') + '">' +
      '<div class="label">' + esc(label) + '</div>' +
      '<div class="value num">' + value + '</div>' +
      (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') +
    '</div>'
  );
}

// سطر «اسم ... رقم»
function line(key, value, extraClass) {
  return (
    '<div class="row-line ' + (extraClass || '') + '">' +
      '<span class="k">' + esc(key) + '</span>' +
      '<span class="v">' + value + '</span>' +
    '</div>'
  );
}

// رسالة ملونة: تنبيه أو خطأ أو تمام
function notice(text, kind) {
  return '<div class="notice ' + (kind || '') + '">' + text + '</div>';
}

// جدول
// head: ["كود", "اسم"...]   rows: [["C-01", "حلواني"...], ...]   foot: صف أخير اختياري
//
// options.hideOnPhone = [2, 4] بيخفي الأعمدة دي على الموبايل بس،
// عشان الجدول يدخل في الشاشة من غير ما رقم يتقطع في النص.
function table(head, rows, options = {}) {
  if (!rows || rows.length === 0) {
    return '<div class="empty">' + esc(options.empty || 'مفيش حاجة هنا لسه') + '</div>';
  }

  const hide = options.hideOnPhone || [];
  const cellTag = (tag, content, index) =>
    '<' + tag + (hide.indexOf(index) !== -1 ? ' class="hide-sm"' : '') + '>' + content + '</' + tag + '>';

  let html = '<div class="table-wrap"><table class="table">';

  html += '<thead><tr>';
  head.forEach((cell, index) => { html += cellTag('th', cell, index); });
  html += '</tr></thead>';

  html += '<tbody>';
  for (const row of rows) {
    const attrs = row.click ? ' class="clickable" data-click="' + esc(row.click) + '"' : '';
    const cells = row.cells || row;
    html += '<tr' + attrs + '>';
    cells.forEach((cell, index) => { html += cellTag('td', cell, index); });
    html += '</tr>';
  }
  html += '</tbody>';

  if (options.foot) {
    html += '<tfoot><tr>';
    options.foot.forEach((cell, index) => { html += cellTag('td', cell, index); });
    html += '</tr></tfoot>';
  }

  html += '</table></div>';
  return html;
}

// قايمة اختيارات جاهزة
// items: [{value, label}]
// ---------- وحدات البند ----------
// الصنف بيتعامل بوحدة المخزن (كجم)، ولو ليه وحدة كبيرة (شيكارة 25 كجم)
// البند في الفاتورة يخليك تختار بينهم، والمخزن بيتحسب بالوحدة الأساسية.
function itemUnits(item) {
  if (!item) return [];
  const list = [item.unit || 'كجم'];
  if (item.pack_unit && !list.includes(item.pack_unit)) list.push(item.pack_unit);
  return list;
}

function lineFactor(item, unitName) {
  if (!item) return 1;
  if (unitName && item.pack_unit && unitName === item.pack_unit) {
    return Number(item.pack_factor) || 1;
  }
  return 1;
}

function fillUnitSelect(selectNode, item) {
  if (!selectNode) return;
  const units = itemUnits(item);
  selectNode.innerHTML = units.map(name =>
    '<option value="' + esc(name) + '">' + esc(name) + '</option>').join('');
}

function options(items, selected, placeholder) {
  let html = placeholder ? '<option value="">' + esc(placeholder) + '</option>' : '';
  for (const item of items) {
    const isSelected = String(item.value) === String(selected) ? ' selected' : '';
    html += '<option value="' + esc(item.value) + '"' + isSelected + '>' + esc(item.label) + '</option>';
  }
  return html;
}

// خانة إدخال جاهزة
function field(label, inputHtml, extraClass) {
  return (
    '<div class="field ' + (extraClass || '') + '">' +
      '<label>' + esc(label) + '</label>' + inputHtml +
    '</div>'
  );
}

// ---------- طرق الدفع ----------
// نفس الثلاثة اللي متسجلين في money.py، عشان الواجهة والسيرفر يتفقوا
function methodOptions() {
  return [
    { value: 'نقدي', label: 'نقدي' },
    { value: 'إنستا باي', label: 'إنستا باي' },
    { value: 'محفظة إلكترونية', label: 'محفظة إلكترونية' },
  ];
}

// ---------- قراءة القيم ----------
function inputValue(root, name) {
  const el = root.querySelector('[name="' + name + '"]');
  return el ? el.value.trim() : '';
}

function inputNumber(root, name) {
  const raw = inputValue(root, name).replace(/,/g, '');
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

// ---------- رسالة قصيرة تحت ----------
let toastTimer = null;

function toast(message, kind) {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = message;
  box.className = 'toast ' + (kind || '');
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, kind === 'bad' ? 6000 : 3500);
}

// ---------- حالة التحميل ----------
function loading(text) {
  return '<div class="loading">' + esc(text || 'لحظة…') + '</div>';
}

function failed(error) {
  return notice('حصل خطأ: ' + esc(error.message || error), 'bad');
}

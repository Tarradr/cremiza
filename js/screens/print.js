/*
  print.js — ورقة الفاتورة: اللي بتتطبع أو تتحفظ PDF.

  الصفحة دي بتفتح لوحدها من غير القايمة والشريط الجانبي:
      #/print/sale/7   أو   #/print/purchases/3

  الشكل هو شكل الورق الرسمي بتاع كريميزا:
      شريط عنابي فوق، بإطار دهبي، واللوجو على الشمال،
      وتحته بيانات الفاتورة، والبنود، والإجماليات، والتوقيعات.

  اللوجو: بيقرأ من web/assets/logo.svg، ولو مش موجود يجرّب logo.png،
  ولو الاتنين مش موجودين بيطلع اسم الشركة بالخط بدل اللوجو — الورقة تفضل كاملة.
  عشان تغيّر اللوجو: حط ملفك بنفس الاسم في web/assets/ ومش محتاج تلمس أي كود.

  قاعدة مهمة: الورق ده بيروح للعميل، فمفيش فيه تكلفة ولا ربح.
  ومفيش رقم ضريبي ولا سجل تجاري (زي ما هو طالب).
*/

// اللوجو مش موجود؟ جرّب اللي بعده، وفي الآخر اسم الشركة
function printLogoFallback(img) {
  const next = img.getAttribute('data-next');
  if (next) {
    img.setAttribute('data-next', '');
    img.src = next;
    return;
  }
  const plate = img.closest('.print-plate');
  if (plate) plate.remove();
  const brand = document.getElementById('printBrand');
  if (brand) brand.classList.add('logo-missing');
}


window.Print = {

  async render(view, kind, id) {
    const isSale = kind === 'sale';
    const isQuotation = kind === 'quotation';
    let data;
    let settings = {};

    const endpoint = isQuotation ? 'quotations' : (isSale ? 'sales' : 'purchases');

    try {
      const results = await Promise.all([
        API.get('/' + endpoint + '/get', { id }),
        API.get('/settings').catch(() => ({})),
      ]);
      data = results[0];
      settings = results[1] || {};
    } catch (error) {
      view.innerHTML = failed(error);
      return;
    }

    const goods = data.lines.reduce(
      (sum, line) => sum + Number(line.qty) * Number(line.unit_price), 0);

    // ---------- البنود: م / الصنف / الوحدة / الكمية / السعر / الإجمالي ----------
    const rows = data.lines.map((line, index) => {
      const cells = [
        '<span class="num">' + (index + 1) + '</span>',
        esc(line.item_name),
        esc(line.item_unit || 'كجم'),
        '<span class="num">' + qty(line.qty) + '</span>',
        '<span class="num">' + money(line.unit_price) + '</span>',
        '<span class="num">' + money(line.qty * line.unit_price) + '</span>',
      ];
      return '<tr>' + cells.map(cell => '<td>' + cell + '</td>').join('') + '</tr>';
    }).join('');

    // ---------- الإجماليات ----------
    if (isQuotation) {
      totals = line('إجمالي البضاعة', num(goods)) +
        line('الإجمالي', num(data.total), 'total');
    }

    let totals2 = isSale
      ? line('إجمالي البضاعة', num(goods)) +
        line('خصم', num(data.discount || 0)) +
        line('نقل', num(data.shipping || 0))
      : line('إجمالي البضاعة', num(goods)) +
        line('نقل', num(data.shipping || 0)) +
        line('تغليف', num(data.packaging || 0)) +
        line('مصاريف تانية', num(data.other_costs || 0));

    totals2 +=
      line('الإجمالي', num(data.total), 'strong') +
      line('المدفوع', num(data.paid_amount)) +
      line(isSale ? 'الباقي' : 'الباقي للمورد', num(data.remaining), 'total');

    if (!isQuotation) {
      totals = totals2;
    }

    const who = isSale || isQuotation
      ? { label: 'العميل', value: (data.customer_code || '') + ' — ' + (data.customer_name || '') }
      : { label: 'المورد', value: (data.supplier_code || '') + ' — ' + (data.supplier_name || '') };

    const docTitle = isQuotation ? 'عرض سعر' : (isSale ? 'فاتورة بيع' : 'فاتورة شراء');
    const docTitleEn = isQuotation ? 'QUOTATION' : (isSale ? 'SALES INVOICE' : 'PURCHASE INVOICE');

    view.innerHTML =
      '<div class="print-bar">' +
        '<button class="btn small ghost" id="printBack">رجوع</button>' +
        '<button class="btn small" id="printNow">طباعة / حفظ PDF</button>' +
      '</div>' +

      '<div class="print-sheet">' +

        // ---------- الشريط العنابي ----------
        '<header class="print-band">' +
          '<div class="print-doc">' +
            '<span class="print-doc-ar">' + esc(docTitle) + '</span>' +
            '<span class="print-doc-en">' + esc(docTitleEn) + '</span>' +
          '</div>' +
          '<div class="print-brand" id="printBrand">' +
            '<div class="print-plate">' +
              '<img class="print-logo" src="assets/logo.svg" data-next="assets/logo.png" alt="" ' +
                'onerror="printLogoFallback(this)">' +
            '</div>' +
            '<div class="print-wordmark">' +
              '<span class="wm-en">CREMIZA</span>' +
              '<span class="wm-ar">كريميزا</span>' +
            '</div>' +
          '</div>' +
        '</header>' +

        // ---------- البيانات ----------
        '<div class="print-meta">' +
          '<div class="meta-cell"><span>رقم الفاتورة</span>' +
            '<strong class="num">' + esc(data.number) + '</strong></div>' +
          '<div class="meta-cell"><span>التاريخ</span>' +
            '<strong class="num">' + esc(data.date) + '</strong></div>' +
          '<div class="meta-cell wide"><span>' + esc(who.label) + '</span>' +
            '<strong>' + esc(who.value) + '</strong></div>' +
          (isQuotation
            ? '<div class="meta-cell"><span>ساري لحد</span>' +
              '<strong class="num">' + esc(data.valid_until || '—') + '</strong></div>'
            : '<div class="meta-cell"><span>طريقة الدفع</span>' +
              '<strong>' + esc(data.method || 'نقدي') + '</strong></div>') +
        '</div>' +

        // ---------- البنود ----------
        '<table class="print-table">' +
          '<thead><tr>' +
            '<th class="c-idx">م</th>' +
            '<th class="c-name">الصنف</th>' +
            '<th class="c-unit">الوحدة</th>' +
            '<th class="c-qty">الكمية</th>' +
            '<th class="c-price">السعر</th>' +
            '<th class="c-total">الإجمالي</th>' +
          '</tr></thead>' +
          '<tbody>' + rows + '</tbody>' +
        '</table>' +

        // ---------- الملاحظات والتوقيعات + الإجماليات ----------
        '<div class="print-bottom">' +
          '<div class="print-side">' +
            '<div class="print-label">ملاحظات</div>' +
            '<div class="print-notes">' + (data.notes ? esc(data.notes) : '&nbsp;') + '</div>' +
            '<div class="print-signs">' +
              '<div class="sign"><span>اسم المندوب</span><i></i></div>' +
              (isQuotation
                ? ''
                : '<div class="sign"><span>' +
                  (isSale ? 'توقيع المستلم' : 'توقيع المورد') + '</span><i></i></div>') +
            '</div>' +
          '</div>' +
          '<div class="print-totals">' + totals + '</div>' +
        '</div>' +

        '<footer class="print-foot">' +
          '<span class="foot-mark">كريميزا</span>' +
          '<span class="foot-line">شكرًا لتعاملكم معنا</span>' +
        '</footer>' +
      '</div>';

    // ---------- الأزرار ----------
    view.querySelector('#printNow').addEventListener('click', () => window.print());
    view.querySelector('#printBack').addEventListener('click', () => {
      if (history.length > 1) {
        history.back();
      } else {
        go('invoices');
      }
    });
  },

  // ============================================================
  // طباعة أي شاشة: بنقرا الكروت والجداول اللي على الشاشة
  // ونطلعها ورقة شركة (هيدر + تاريخ + تذييل) تتطبع أو تتحفظ PDF.
  // ============================================================
  screen() {
    const view = document.getElementById('view');
    const titleNode = document.getElementById('screenTitle');
    const title = (titleNode && titleNode.textContent.trim()) || 'ورقة';
    const sections = collectScreen(view);

    if (!sections.length) {
      toast('الشاشة دي مفيهاش بيانات تتطبع', 'warn');
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const overlay = document.createElement('div');
    overlay.className = 'print-overlay';
    overlay.innerHTML =
      '<div class="print-bar">' +
        '<button class="btn small" id="sheetPrint">طباعة / حفظ PDF</button>' +
        '<button class="btn small ghost" id="sheetClose">قفل</button>' +
      '</div>' +
      '<div class="print-sheet running-foot">' +
        '<header class="print-band">' +
          '<div class="print-doc">' +
            '<span class="print-doc-ar">' + esc(title) + '</span>' +
            '<span class="print-doc-en">' + esc(today) + '</span>' +
          '</div>' +
          '<div class="print-brand">' +
            '<div class="print-plate">' +
              '<img class="print-logo" src="assets/logo.svg" data-next="assets/logo.png" alt="" ' +
                'onerror="printLogoFallback(this)">' +
            '</div>' +
            '<div class="print-wordmark">' +
              '<span class="wm-en">CREMIZA</span>' +
              '<span class="wm-ar">كريميزا</span>' +
            '</div>' +
          '</div>' +
        '</header>' +
        sections.map(sectionHTML).join('') +
        '<footer class="print-foot">' +
          '<span class="foot-mark">كريميزا</span>' +
          '<span class="foot-line">تاريخ الطباعة ' + esc(today) + '</span>' +
        '</footer>' +
      '</div>';

    document.body.appendChild(overlay);
    document.body.classList.add('sheet-open');

    const close = () => {
      overlay.remove();
      document.body.classList.remove('sheet-open');
    };
    overlay.querySelector('#sheetPrint').addEventListener('click', () => window.print());
    overlay.querySelector('#sheetClose').addEventListener('click', close);
    window.addEventListener('afterprint', close, { once: true });
  },
};

// ============================================================
// قراءة الشاشة: كروت فيها «اسم / رقم»، وجداول، ومربعات أرقام
// ============================================================
function collectScreen(view) {
  if (!view) return [];
  const sections = [];

  for (const card of view.querySelectorAll('.card')) {
    const heading = card.querySelector('.card-head h2');
    const lines = [];
    for (const row of card.querySelectorAll('.row-line')) {
      const key = row.querySelector('.k');
      const value = row.querySelector('.v');
      if (key && value) lines.push([key.textContent.trim(), value.textContent.trim()]);
    }
    const tables = [...card.querySelectorAll('table.table')].map(readTable);
    if (lines.length || tables.length) {
      sections.push({ title: heading ? heading.textContent.trim() : '', lines, tables });
    }
  }

  // مربعات الأرقام اللي فوق (لوحة التحكم)
  const kpis = [...view.querySelectorAll('.kpi')].map(kpi => {
    const label = kpi.querySelector('.label');
    const value = kpi.querySelector('.value');
    return [label ? label.textContent.trim() : '', value ? value.textContent.trim() : ''];
  }).filter(pair => pair[0] || pair[1]);
  if (kpis.length) sections.unshift({ title: 'الأرقام', lines: kpis, tables: [] });

  // جداول بره الكروت
  const loose = [...view.querySelectorAll('table.table')]
    .filter(table => !table.closest('.card'))
    .map(readTable);
  if (loose.length) sections.push({ title: '', lines: [], tables: loose });

  return sections;
}

function readTable(table) {
  const headers = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
  const rows = [...table.querySelectorAll('tbody tr')].map(tr =>
    [...tr.querySelectorAll('td')].map(td => td.textContent.trim()));
  return { headers, rows };
}

function sectionHTML(section) {
  const lines = section.lines.map(pair =>
    '<div class="row-line"><span class="k">' + esc(pair[0]) + '</span>' +
    '<span class="v num">' + esc(pair[1]) + '</span></div>').join('');

  const tables = section.tables.map(table => {
    const head = table.headers.map(cell => '<th>' + esc(cell) + '</th>').join('');
    const body = table.rows.map(row =>
      '<tr>' + row.map(cell => '<td>' + esc(cell) + '</td>').join('') + '</tr>').join('');
    return '<table class="print-table"><thead><tr>' + head + '</tr></thead>' +
           '<tbody>' + body + '</tbody></table>';
  }).join('');

  if (!lines && !tables) return '';
  return '<section class="print-section">' +
    (section.title ? '<h3 class="print-section-title">' + esc(section.title) + '</h3>' : '') +
    (lines ? '<div class="print-lines">' + lines + '</div>' : '') +
    tables +
  '</section>';
}

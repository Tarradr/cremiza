/*
  analysis.js — تبويبات التحليل اللي جوه شاشة «التقارير».

  كشف حساب (عميل أو مورد) · أعمار الديون · ربح الصنف · ربح العميل ·
  تدفق الفلوس · حساب الشريك · أداء المندوبين.

  كل رقم هنا جاي من الحركات المسجلة (GET /analysis/...)، مفيش رقم مكتوب بإيد.
  الشاشة دي بتتحط في window.AnalysisTabs، والتقارير بتنادي اللي مطلوب.
*/

window.AnalysisTabs = window.AnalysisTabs || {};

// ============================================================
// كشف حساب — عميل أو مورد
// ============================================================
window.AnalysisTabs.statement = async function (state) {
  const [customers, suppliers] = await Promise.all([
    API.get('/customers'),
    API.get('/suppliers'),
  ]);

  if (!state.statementKind) state.statementKind = 'customer';

  // بنرسم الكارت فاضي، وبعد ما يتحط على الشاشة بنملا اللي جواه،
  // عشان الزرار اللي بيغيّر بين عميل ومورد يفضل شغال من غير ما نعيد الشاشة كلها.
  setTimeout(() => drawStatement(state, customers, suppliers), 0);

  return card('كشف حساب', '<div id="statementBox"></div>', 'حركة الحساب من أول يوم لآخر يوم');
};

async function drawStatement(state, customers, suppliers) {
  const box = document.getElementById('statementBox');
  if (!box) return;

  const isCustomer = state.statementKind !== 'supplier';
  const people = isCustomer ? customers : suppliers;
  const code = isCustomer ? state.statementCustomer : state.statementSupplier;
  const chosen = people.find(row => row.code === code) || people[0];

  if (isCustomer && chosen) state.statementCustomer = chosen.code;
  if (!isCustomer && chosen) state.statementSupplier = chosen.code;

  const picker =
    '<div class="form-grid">' +
      field('الحساب',
        '<select name="statementKind">' +
          '<option value="customer"' + (isCustomer ? ' selected' : '') + '>عميل</option>' +
          '<option value="supplier"' + (isCustomer ? '' : ' selected') + '>مورد</option>' +
        '</select>') +
      field(isCustomer ? 'العميل' : 'المورد',
        '<select name="statementPerson">' +
          options(people.map(row => ({
            value: row.code,
            label: row.code + ' — ' + row.name,
          })), chosen ? chosen.code : '', people.length ? '' : 'مفيش حسابات لسه') +
        '</select>') +
    '</div>';

  const head =
    '<div class="card-foot" style="justify-content:flex-start">' +
      '<button type="button" class="btn small ghost" id="statementPrint">اطبع كشف الحساب</button>' +
    '</div>';

  if (!people.length) {
    box.innerHTML = picker +
      notice(isCustomer ? 'مفيش عملاء لسه — ضيفهم من «العملاء والموردون».'
        : 'مفيش موردين لسه — ضيفهم من «العملاء والموردون».', 'warn');
    bindStatement(state, customers, suppliers);
    return;
  }

  let data = null;
  let problem = '';
  try {
    data = isCustomer
      ? await API.get('/analysis/statement', { customer: chosen.code })
      : await API.get('/analysis/supplier-statement', { supplier: chosen.code });
  } catch (error) {
    problem = error.message || String(error);
  }

  if (problem) {
    box.innerHTML = picker + notice('مش عارف أطلع الكشف: ' + esc(problem), 'bad');
    bindStatement(state, customers, suppliers);
    return;
  }

  const head_columns = isCustomer
    ? ['التاريخ', 'المستند', 'الحركة', 'عليه', 'دفع', 'الرصيد']
    : ['التاريخ', 'المستند', 'الحركة', 'دفعنا', 'اتحسب علينا', 'الرصيد'];

  const rows = data.rows.map(row => [
    row.date ? '<span class="num">' + esc(row.date) + '</span>' : '<span class="muted">—</span>',
    esc(row.document),
    esc(row.kind),
    row.debit ? num(row.debit) : '<span class="muted">—</span>',
    row.credit ? num(row.credit) : '<span class="muted">—</span>',
    signed(row.balance),
  ]);

  const closing = isCustomer
    ? (data.closing_balance > 0
      ? line('إجمالي اللي عليه', money(data.closing_balance) + ' ' + esc(CURRENCY), 'total')
      : line('الحساب مسدّد', money(0) + ' ' + esc(CURRENCY), 'total'))
    : (data.closing_balance > 0
      ? line('إجمالي اللي ليه عليك', money(data.closing_balance) + ' ' + esc(CURRENCY), 'total')
      : line('مفيش حاجة ليه عندك', money(0) + ' ' + esc(CURRENCY), 'total'));

  const name = isCustomer ? data.customer_name : data.supplier_name;
  const personCode = isCustomer ? data.customer_code : data.supplier_code;

  box.innerHTML = picker +
    '<div class="rows" style="margin:12px 0 4px">' +
      line('الحساب', esc(personCode + ' — ' + name)) +
      line('عدد الحركات', String(Math.max(0, data.rows.length - 1))) +
    '</div>' +
    table(head_columns, rows, { empty: 'مفيش حركة على الحساب لسه', hideOnPhone: [1] }) +
    '<div class="rows" style="margin-top:10px">' + closing + '</div>' +
    head;

  bindStatement(state, customers, suppliers);
}

function bindStatement(state, customers, suppliers) {
  const box = document.getElementById('statementBox');
  if (!box) return;

  const kind = box.querySelector('[name="statementKind"]');
  if (kind) {
    kind.addEventListener('change', () => {
      state.statementKind = kind.value;
      drawStatement(state, customers, suppliers);
    });
  }

  const person = box.querySelector('[name="statementPerson"]');
  if (person) {
    person.addEventListener('change', () => {
      if (state.statementKind === 'supplier') state.statementSupplier = person.value;
      else state.statementCustomer = person.value;
      drawStatement(state, customers, suppliers);
    });
  }

  const print = box.querySelector('#statementPrint');
  if (print) {
    print.addEventListener('click', () => {
      if (window.Print && window.Print.screen) window.Print.screen();
    });
  }
}

// ============================================================
// أعمار الديون
// ============================================================
window.AnalysisTabs.aged = async function (state) {
  const data = await API.get('/analysis/aged-debts', { as_of: state.asOf });

  const rows = data.customers.map(row => [
    '<span class="tag grey">' + esc(row.code) + '</span>',
    esc(row.name),
    row.d0_30 ? num(row.d0_30) : '<span class="muted">—</span>',
    row.d31_60 ? num(row.d31_60) : '<span class="muted">—</span>',
    row.d61_90 ? num(row.d61_90) : '<span class="muted">—</span>',
    row.d90_plus ? num(row.d90_plus) : '<span class="muted">—</span>',
    '<strong>' + num(row.total) + '</strong>',
  ]);

  return card('أعمار الديون',
    '<div class="form-grid">' +
      field('لحد تاريخ', '<input type="date" name="as_of" data-asof value="' + esc(state.asOf) + '">') +
    '</div>' +
    table(['الكود', 'العميل', '١–٣٠ يوم', '٣١–٦٠', '٦١–٩٠', 'أكتر من ٩٠', 'الإجمالي'], rows, {
      empty: 'مفيش فلوس متأخرة على حد',
      foot: ['المجموع', '',
        num(data.totals.d0_30), num(data.totals.d31_60),
        num(data.totals.d61_90), num(data.totals.d90_plus),
        '<strong>' + num(data.totals.total) + '</strong>'],
      hideOnPhone: [3, 4],
    }),
    'اللي لسه ماوصلش لحد ' + longDate(state.asOf)
  );
};

// ============================================================
// ربح الصنف
// ============================================================
window.AnalysisTabs.item = async function (state) {
  const data = await API.get('/analysis/profit-by-item', { month: state.month });

  const rows = data.items.map(row => {
    const profit = row.profit === undefined ? row.revenue - row.cost : row.profit;
    return [
      '<span class="tag grey">' + esc(row.code) + '</span>',
      esc(row.name),
      num(row.qty, 'qty') + ' <span class="muted">' + esc(row.unit || '') + '</span>',
      num(row.revenue),
      num(row.cost),
      signed(profit),
    ];
  });

  return card('ربح الصنف',
    '<div class="form-grid">' +
      field('الشهر', '<input type="month" name="month" data-month value="' + esc(state.month) + '">') +
    '</div>' +
    table(['الكود', 'الصنف', 'الكمية', 'البيع', 'التكلفة', 'الربح'], rows, {
      empty: 'مفيش مبيعات في الشهر ده',
      foot: ['المجموع', '', '', num(data.total_revenue), num(data.total_cost), signed(data.total_profit)],
      hideOnPhone: [3],
    }),
    monthName(state.month)
  );
};

// ============================================================
// ربح العميل
// ============================================================
window.AnalysisTabs.customer = async function (state) {
  const data = await API.get('/analysis/profit-by-customer', { month: state.month });

  const rows = data.customers.map(row => {
    const profit = row.profit === undefined ? row.sales - row.cost : row.profit;
    return [
      '<span class="tag grey">' + esc(row.code) + '</span>',
      esc(row.name),
      String(row.invoices),
      num(row.sales),
      signed(profit),
    ];
  });

  return card('ربح العميل',
    '<div class="form-grid">' +
      field('الشهر', '<input type="month" name="month" data-month value="' + esc(state.month) + '">') +
    '</div>' +
    table(['الكود', 'العميل', 'فواتير', 'البيع', 'الربح'], rows, {
      empty: 'مفيش مبيعات في الشهر ده',
      foot: ['المجموع', '', '', num(data.total_sales), signed(data.total_profit)],
      hideOnPhone: [3],
    }),
    monthName(state.month)
  );
};

// ============================================================
// تدفق الفلوس
// ============================================================
window.AnalysisTabs.cashflow = async function (state) {
  const data = await API.get('/analysis/cash-flow', { months: state.cashMonths });

  const rows = data.months.map(row => [
    esc(monthName(row.month)),
    num(row.money_in),
    num(row.money_out),
    signed(row.net),
    '<strong>' + num(row.balance) + '</strong>',
  ]);

  return card('تدفق الفلوس',
    '<div class="form-grid">' +
      field('آخر كام شهر',
        '<select data-cashmonths>' +
          [3, 6, 12].map(n =>
            '<option value="' + n + '"' + (Number(state.cashMonths) === n ? ' selected' : '') + '>' +
            n + ' شهور</option>').join('') +
        '</select>') +
    '</div>' +
    table(['الشهر', 'داخل', 'خارج', 'الصافي', 'الرصيد'], rows, {
      empty: 'مفيش حركة فلوس لسه',
      foot: ['الرصيد دلوقتي', '', '', '', '<strong>' + num(data.closing_balance) + '</strong>'],
      hideOnPhone: [3],
    }),
    'داخل = مبيعات كاش + تحصيلات · خارج = مشتريات + سداد + مصاريف'
  );
};

// ============================================================
// حساب الشريك
// ============================================================
window.AnalysisTabs.partner = async function (state) {
  const data = await API.get('/analysis/partner', { month: state.month });

  return card('حساب الشريك',
    '<div class="form-grid">' +
      field('الشهر', '<input type="month" name="month" data-month value="' + esc(state.month) + '">') +
    '</div>' +
    '<div class="rows" style="margin-top:12px">' +
      line('الشريك', esc(data.partner)) +
      line('النسبة', num(data.percent, 'qty') + ' %') +
      line('المبيعات', num(data.basis.sales)) +
      line('تكلفة البضاعة', num(data.basis.cost)) +
      line('تالف وهالك', num(data.basis.damage)) +
      line('مصاريف متغيرة', num(data.basis.expenses)) +
      line('تكلفة التشغيل', num(data.basis.operating)) +
      line('صافي الربح', signed(data.net_profit), 'total') +
      line('نصيب الشريك', num(data.commission)) +
      line('الباقي ليك', signed(data.his_share), 'total') +
    '</div>' +
    '<p class="muted" style="font-size:12.5px;margin-top:8px">' +
      'النسبة واسم الشريك بيتظبطوا من الإعدادات.</p>',
    monthName(state.month)
  );
};

// ============================================================
// المندوبين
// ============================================================
window.AnalysisTabs.rep = async function (state) {
  const data = await API.get('/analysis/sales-by-rep', { month: state.month });

  const rows = data.reps.map(row => {
    const profit = row.profit === undefined ? row.sales - row.cost : row.profit;
    return [
      esc(row.name),
      String(row.invoices),
      num(row.sales),
      signed(profit),
    ];
  });

  return card('أداء المندوبين',
    '<div class="form-grid">' +
      field('الشهر', '<input type="month" name="month" data-month value="' + esc(state.month) + '">') +
    '</div>' +
    table(['المندوب', 'فواتير', 'البيع', 'الربح'], rows, {
      empty: 'مفيش مبيعات مسجلة على مندوب في الشهر ده',
      foot: ['المجموع', '', num(data.total_sales), signed(data.total_profit)],
      hideOnPhone: [2],
    }),
    monthName(state.month)
  );
};

// ============================================================
// مقارنة أسعار المشتريات من كل مورد
// ============================================================
window.AnalysisTabs.prices = async function (state) {
  const data = await API.get('/analysis/supplier-prices', { flag_percent: state.priceFlag || 10 });
  if (!state.priceFlag) state.priceFlag = data.flag_percent || 10;

  setTimeout(() => drawPrices(state, data), 0);

  return card('مقارنة أسعار المشتريات',
    '<div id="pricesBox"></div>',
    'سعر كل مورد جنب التاني لنفس الصنف — فواتير شراء وعروض موردين'
  );
};

function drawPrices(state, data) {
  const box = document.getElementById('pricesBox');
  if (!box) return;

  const flag = Number(state.priceFlag) || 10;
  const chosen = state.priceItem || '';

  if (!data.items.length) {
    box.innerHTML = notice('لسه مفيش أسعار — سجّل فاتورة شراء أو عرض سعر مورد من «عروض الموردين» عشان المقارنة تبان.', 'warn');
    return;
  }

  // الفرق بيتحسب هنا، عشان تغيير النسبة يبان فورًا من غير ما نطلب البيانات تاني
  const withGap = data.items.map(row => Object.assign({}, row, {
    has_gap: row.suppliers_count > 1 && row.spread_percent >= flag - 0.0001,
  }));
  const gaps = withGap.filter(row => row.has_gap);

  const picker =
    '<div class="form-grid">' +
      field('وريني', '<select name="priceView">' +
        '<option value="gaps"' + (state.priceView === 'all' ? '' : ' selected') + '>اللي فيه فرق يستاهل</option>' +
        '<option value="all"' + (state.priceView === 'all' ? ' selected' : '') + '>كل الأصناف</option>' +
        '</select>') +
      field('الفرق يستاهل لو', '<select name="priceFlag">' +
        [5, 10, 15, 20].map(n =>
          '<option value="' + n + '"' + (Number(flag) === n ? ' selected' : '') + '>' +
          n + '% أو أكتر</option>').join('') +
        '</select>') +
    '</div>' +
    '<div class="card-foot" style="justify-content:flex-start">' +
      '<button type="button" class="btn small ghost" id="pricesPrint">اطبع المقارنة</button>' +
    '</div>';

  const shown = state.priceView === 'all' ? withGap : gaps;

  const overviewRows = shown.map(row => {
    const cheap = row.cheapest;
    const pricey = row.priciest;
    return [
      '<span class="tag grey">' + esc(row.code) + '</span>',
      esc(row.name),
      String(row.suppliers_count),
      cheap ? '<strong>' + num(cheap.last_price) + '</strong> ' +
        '<span class="muted">' + esc(cheap.name) + '</span>' : '<span class="muted">—</span>',
      pricey ? num(pricey.last_price) + ' <span class="muted">' + esc(pricey.name) + '</span>' : '<span class="muted">—</span>',
      row.has_gap ? '<span class="num pos">' + num(row.spread_percent) + ' %</span>' : '<span class="muted">—</span>',
    ];
  });

  const overview = card('كل الأصناف',
    table(['الكود', 'الصنف', 'موردين', 'أرخص مورد', 'أغلى مورد', 'الفرق'], overviewRows, {
      empty: state.priceView === 'all'
        ? 'مفيش مشتريات مسجلة لسه'
        : 'مفيش صنف فيه فرق ' + flag + '% أو أكتر — الأسعار قريبة من بعضها',
      hideOnPhone: [2, 4],
    }),
    shown.length + ' صنف · الفرق محسوب على آخر سعر لكل مورد (فاتورة أو عرض سعر)'
  );

  // تفاصيل صنف واحد: كل مورد وسعره
  const options_ = data.items.map(row => ({ value: row.code, label: row.code + ' — ' + row.name }));
  const selected = data.items.find(row => row.code === chosen) || gaps[0] || data.items[0];

  const detailRows = selected.suppliers.map((row, index) => {
    const cheapest = index === 0 && selected.suppliers_count > 1;
    const fromQuote = row.last_source === 'عرض سعر';
    const sourceBadge = fromQuote
      ? '<span class="tag">عرض سعر</span>'
      : '<span class="tag grey">فاتورة</span>';
    return [
      '<span class="tag grey">' + esc(row.code) + '</span>',
      esc(row.name) + (cheapest ? ' <span class="tag">الأرخص</span>' : ''),
      '<strong>' + num(row.last_price) + '</strong>',
      sourceBadge + ' ' +
        (row.last_date ? '<span class="num">' + esc(row.last_date) + '</span>' : '<span class="muted">—</span>') +
        (row.last_stale ? ' <span class="tag warn">قديم</span>' : ''),
      num(row.min_price),
      num(row.avg_price),
      String(row.invoices),
      row.quotes ? String(row.quotes) : '<span class="muted">—</span>',
    ];
  });

  const detail = card('تفاصيل صنف',
    '<div class="form-grid">' +
      field('الصنف', '<select name="priceItem">' + options(options_, selected.code) + '</select>') +
    '</div>' +
    '<div class="rows" style="margin:12px 0 4px">' +
      line('عدد الموردين', String(selected.suppliers_count)) +
      (selected.cheapest
        ? line('أرخص مورد دلوقتي', esc(selected.cheapest.name) + ' — ' + num(selected.cheapest.last_price))
        : '') +
      (selected.priciest
        ? line('أغلى مورد', esc(selected.priciest.name) + ' — ' + num(selected.priciest.last_price))
        : '') +
      (selected.suppliers_count > 1
        ? line('الفرق بين الأرخص والأغلى',
          num(selected.spread) + ' (' + num(selected.spread_percent) + ' %)',
          selected.has_gap ? 'total' : '')
        : '') +
    '</div>' +
    table(['الكود', 'المورد', 'آخر سعر', 'السعر من', 'أقل سعر فاتورة', 'متوسط فاتورة', 'فواتير', 'عروض'], detailRows, {
      empty: 'مفيش أسعار للصنف ده',
      hideOnPhone: [4, 5, 7],
    }) +
    '<p class="muted" style="font-size:12.5px;margin-top:8px">' +
      'الأسعار كلها لسعر الوحدة الأساسية للصنف (' + esc(selected.unit || 'كجم') + ')، ' +
      'ومش محسوب فيها النقل والتغليف. «آخر سعر» ممكن يكون من فاتورة شراء أو من عرض سعر ' +
      'مسجل — والمصدر مكتوب جنبه.</p>',
    selected.code
  );

  box.innerHTML = picker + overview + detail;

  const view = box.querySelector('[name="priceView"]');
  if (view) {
    view.addEventListener('change', () => {
      state.priceView = view.value;
      drawPrices(state, data);
    });
  }

  const flagSelect = box.querySelector('[name="priceFlag"]');
  if (flagSelect) {
    flagSelect.addEventListener('change', () => {
      state.priceFlag = Number(flagSelect.value) || 10;
      drawPrices(state, data);
    });
  }

  const itemSelect = box.querySelector('[name="priceItem"]');
  if (itemSelect) {
    itemSelect.addEventListener('change', () => {
      state.priceItem = itemSelect.value;
      drawPrices(state, data);
    });
  }

  const print = box.querySelector('#pricesPrint');
  if (print) {
    print.addEventListener('click', () => {
      if (window.Print && window.Print.screen) window.Print.screen();
    });
  }
}

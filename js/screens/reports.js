/*
  reports.js — التقارير: الشهر، اليوم، الأرصدة، وقيمة المخزن.

  كل الأرقام هنا محسوبة من الحركات المسجلة. مفيش رقم بيتكتب بإيدك،
  عشان لو الحركة اتصلحت، التقرير يتصلح معاها.
*/

window.Screens = window.Screens || {};

window.Screens.reports = {
  title: 'التقارير',

  async render(view) {
    const state = {
      tab: window.Screens.reports.lastTab || 'month',
      month: thisMonth(),
      date: today(),
      asOf: today(),
      cashMonths: 6,
      statementCustomer: '',
    };

    view.innerHTML =
      '<div class="tabs" id="reportTabs">' +
        '<button data-tab="month">الشهر</button>' +
        '<button data-tab="day">اليوم</button>' +
        '<button data-tab="balances">الأرصدة</button>' +
        '<button data-tab="stock">قيمة المخزن</button>' +
        '<button data-tab="prices">أسعار الموردين</button>' +
        '<button data-tab="item">ربح صنف</button>' +
        '<button data-tab="customer">ربح عميل</button>' +
        '<button data-tab="statement">كشف حساب</button>' +
        '<button data-tab="aged">أعمار الديون</button>' +
        '<button data-tab="cashflow">تدفق الفلوس</button>' +
        '<button data-tab="partner">الشريك</button>' +
        '<button data-tab="rep">المندوبين</button>' +
      '</div>' +
      '<div id="reportBox"></div>';

    const box = view.querySelector('#reportBox');

    // ---------- ملخص الشهر ----------
    async function monthTab() {
      const summary = await API.get('/reports/month', { month: state.month });
      return card('ملخص الشهر',
        '<div class="form-grid">' +
          field('الشهر', '<input type="month" name="month" value="' + state.month + '" id="monthInput">') +
        '</div>' +
        '<div class="rows" style="margin-top:12px">' +
          line('المبيعات', num(summary.sales_total)) +
          line('مرتجعات', num(summary.returns_total)) +
          line('تالف وهالك', num(summary.damage_cost)) +
          line('تكلفة البضاعة المبيعة', num(summary.sales_cost)) +
          line('ربح البضاعة', num(summary.gross_profit)) +
          line('مشتريات الشهر', num(summary.purchases_total)) +
          line('تحصيلات الشهر', num(summary.collections_total)) +
          line('مصاريف متغيرة', num(summary.expenses_total)) +
          line('تكلفة التشغيل', num(summary.operating_total)) +
          line('صافي الشهر', signed(summary.net_profit), 'total') +
        '</div>' +
        '<div class="rows" style="margin-top:12px">' +
          line('كيلو مبيع', num(summary.kg_sold, 'qty')) +
          line('كيلو مشترى', num(summary.kg_bought, 'qty')) +
          line('تكلفة التشغيل للكيلو', num(summary.operating_per_kg)) +
          line('تكلفة الكيلو الكاملة', num(summary.full_cost_per_kg)) +
        '</div>',
        monthName(state.month)
      );
    }

    // ---------- تقرير اليوم ----------
    async function dayTab() {
      const day = await API.get('/reports/day', { date: state.date });
      const cashRows = day.cash_by_method.map(account => [
        esc(account.method),
        num(account.balance),
      ]);

      return card('تقرير اليوم',
        '<div class="form-grid">' +
          field('التاريخ', '<input type="date" name="date" value="' + state.date + '" id="dayInput">') +
        '</div>' +
        '<div class="rows" style="margin-top:12px">' +
          line('عدد فواتير البيع', day.sales_invoices) +
          line('مبيعات', num(day.sales_total)) +
          line('مدفوع من المبيعات', num(day.sales_paid)) +
          line('آجل على العملاء', num(day.sales_credit)) +
          line('ربح اليوم', num(day.sales_profit)) +
          line('تحصيلات', num(day.collections)) +
          line('مرتجعات', num(day.returns_total)) +
          line('كاش اترد في المرتجعات', num(day.returns_refunded)) +
          line('تالف وهالك', num(day.damage_cost)) +
          line('مشتريات', num(day.purchases_total)) +
          line('سداد موردين', num(day.supplier_payments)) +
          line('مصاريف', num(day.expenses)) +
          line('داخل الخزينة', num(day.money_in)) +
          line('خارج من الخزينة', num(day.money_out)) +
          line('صافي حركة الفلوس', num(day.net_cash), 'total') +
        '</div>' +
        '<div style="margin-top:14px">' +
          table(['الطريقة', 'الرصيد آخر اليوم'], cashRows) +
        '</div>' +
        '<div class="rows" style="margin-top:10px">' +
          line('إجمالي اللي عند العملاء', num(day.total_receivable)) +
          line('إجمالي اللي عليك للموردين', num(day.total_payable)) +
          line('إجمالي الفلوس', num(day.cash_total), 'total') +
        '</div>',
        longDate(state.date)
      );
    }

    // ---------- الأرصدة ----------
    async function balancesTab() {
      const balances = await API.get('/reports/balances');

      const customerRows = balances.customers.map(row => [
        '<span class="tag grey">' + esc(row.code) + '</span>',
        esc(row.name),
        num(row.balance),
      ]);

      const supplierRows = balances.suppliers.map(row => [
        '<span class="tag grey">' + esc(row.code) + '</span>',
        esc(row.name),
        num(row.balance),
      ]);

      return card('اللي عند العملاء',
          table(['الكود', 'العميل', 'عليه'], customerRows, {
            empty: 'مفيش عملاء لسه',
            foot: ['المجموع', '', money(balances.total_receivable)],
          }),
          'كل الأرصدة لحد النهارده'
        ) +
        card('اللي عليك للموردين',
          table(['الكود', 'المورد', 'ليه'], supplierRows, {
            empty: 'مفيش موردين لسه',
            foot: ['المجموع', '', money(balances.total_payable)],
          })
        );
    }

    // ---------- قيمة المخزن ----------
    async function stockTab() {
      const value = await API.get('/reports/stock-value');

      const rows = value.items.map(item => [
        '<span class="tag grey">' + esc(item.code) + '</span>',
        esc(item.name),
        num(item.qty, 'qty'),
        num(item.avg_cost),
        num(item.value),
      ]);

      return card('قيمة المخزن بالتكلفة',
        table(['الكود', 'الصنف', 'الكمية', 'متوسط التكلفة', 'القيمة'], rows, {
          empty: 'مفيش أصناف لسه',
          foot: ['المجموع', '', qty(value.total_qty), money(value.avg_cost), money(value.total_value)],
        }),
        'بالتكلفة الفعلية (FIFO) مش بسعر البيع'
      );
    }

    // ---------- الرسم ----------
    async function paint() {
      box.innerHTML = loading();
      try {
        if (state.tab === 'month') {
          box.innerHTML = await monthTab();
          box.querySelector('#monthInput').addEventListener('change', event => {
            state.month = event.target.value || thisMonth();
            paint();
          });
        } else if (state.tab === 'day') {
          box.innerHTML = await dayTab();
          box.querySelector('#dayInput').addEventListener('change', event => {
            state.date = event.target.value || today();
            paint();
          });
        } else if (state.tab === 'balances') {
          box.innerHTML = await balancesTab();
        } else if (state.tab === 'stock') {
          box.innerHTML = await stockTab();
        } else if (window.AnalysisTabs && window.AnalysisTabs[state.tab]) {
          box.innerHTML = await window.AnalysisTabs[state.tab](state);
        } else {
          box.innerHTML = await stockTab();
        }
      } catch (error) {
        box.innerHTML = failed(error);
      }
    }

    // أي تغيير في الشهر أو التاريخ أو العميل بيعيد رسم نفس التبويب
    box.addEventListener('change', event => {
      const month = event.target.closest('[data-month]');
      if (month) {
        state.month = month.value || thisMonth();
        paint();
        return;
      }
      const asOf = event.target.closest('[data-asof]');
      if (asOf) {
        state.asOf = asOf.value || today();
        paint();
        return;
      }
      const customer = event.target.closest('[data-customer]');
      if (customer) {
        state.statementCustomer = customer.value;
        paint();
        return;
      }
      const months = event.target.closest('[data-cashmonths]');
      if (months) {
        state.cashMonths = Number(months.value) || 6;
        paint();
      }
    });

    view.querySelectorAll('#reportTabs button').forEach(button => {
      button.classList.toggle('active', button.dataset.tab === state.tab);
      button.addEventListener('click', () => {
        view.querySelectorAll('#reportTabs button').forEach(b => b.classList.remove('active'));
        button.classList.add('active');
        state.tab = button.dataset.tab;
        window.Screens.reports.lastTab = state.tab;
        paint();
      });
    });

    await paint();
  },
};

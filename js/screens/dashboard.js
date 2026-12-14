/*
  dashboard.js — اللوحة: نظرة واحدة على فلوسك وبضاعتك.

  مفيش رقم بيتكتب هنا: كل الأرقام جاية من التقارير اللي في السيرفر،
  وده اللي بيخليها مطابقة للدفاتر بالظبط.
*/

window.Screens = window.Screens || {};

window.Screens.dashboard = {
  title: 'اللوحة',

  async render(view) {
    const date = today();
    const month = thisMonth();

    const [cash, balances, stockValue, day, monthSummary, stock, sales, purchases] =
      await Promise.all([
        API.get('/reports/cash'),
        API.get('/reports/balances'),
        API.get('/reports/stock-value'),
        API.get('/reports/day', { date }),
        API.get('/reports/month', { month }),
        API.get('/stock'),
        API.get('/sales'),
        API.get('/purchases'),
      ]);

    const lowStock = stock.filter(item => item.needs_reorder && item.qty > 0)
      .concat(stock.filter(item => item.qty <= 0));

    let html = '';

    // ---------- أول مرة: مفيش بيانات ----------
    if (stock.length === 0) {
      html += card(
        'ابدأ من هنا',
        '<p class="muted">النظام فاضي لسه. امشي بالترتيب ده وكل حاجة هتظبط لوحدها:</p>' +
        '<div class="rows">' +
          line('1) الأصناف اللي بتبيعها', '<button class="btn small" data-go="items">الأصناف</button>') +
          line('2) الموردين اللي بتشتري منهم', '<button class="btn small ghost" data-go="people">العملاء والموردين</button>') +
          line('3) فاتورة شراء تدخل المخزن', '<button class="btn small ghost" data-go="purchase">فاتورة شراء</button>') +
        '</div>'
      );
    }

    // ---------- الأرقام الكبيرة ----------
    html += '<div class="kpis">' +
      kpi('فلوس في الخزينة', money(cash.total), 'نقدي + إنستا باي + محفظة', 'brand') +
      kpi('عند العملاء', money(balances.total_receivable), 'فلوس ليك لسه ماوصلتش') +
      kpi('عليك للموردين', money(balances.total_payable), 'فلوس لسه هتدفعها') +
      kpi('قيمة المخزن', money(stockValue.total_value), qty(stockValue.total_qty) + ' وحدة بالتكلفة') +
    '</div>';

    // ---------- النهاردة والشهر ----------
    const todayCard = card(
      'النهاردة',
      '<div class="rows">' +
        line('مبيعات', num(day.sales_total) + ' <span class="muted">(' + day.sales_invoices + ' فاتورة)</span>') +
        line('منها آجل', num(day.sales_credit)) +
        line('تحصيلات', num(day.collections)) +
        line('مصاريف', num(day.expenses)) +
        line('صافي حركة الفلوس', num(day.net_cash), 'total') +
      '</div>',
      longDate(date)
    );

    const monthCard = card(
      'الشهر',
      '<div class="rows">' +
        line('مبيعات', num(monthSummary.sales_total)) +
        line('تكلفة المبيعات', num(monthSummary.sales_cost)) +
        line('ربح البضاعة', num(monthSummary.gross_profit)) +
        line('مصاريف + تشغيل', num(monthSummary.expenses_total + monthSummary.operating_total)) +
        line('صافي الشهر', num(monthSummary.net_profit), 'total') +
        line('تكلفة الكيلو الكاملة', num(monthSummary.full_cost_per_kg) + ' <span class="muted">/كجم</span>') +
      '</div>',
      monthName(month)
    );

    html += '<div class="grid two">' + todayCard + monthCard + '</div>';

    // ---------- فلوسك فين ----------
    const cashRows = cash.accounts.map(account => [
      esc(account.method),
      num(account.money_in),
      num(account.money_out),
      '<strong>' + num(account.balance) + '</strong>',
    ]);

    const cashCard = card(
      'فلوسك فين',
      table(['الطريقة', 'داخل', 'خارج', 'الرصيد'], cashRows, { empty: 'مفيش حركة فلوس لسه' }),
      'المجموع: ' + money(cash.total) + ' ' + CURRENCY
    );

    // ---------- تنبيهات المخزن ----------
    let stockCard;
    if (lowStock.length === 0) {
      stockCard = card('المخزن', '<div class="empty">كل الأصناف فوق حد الطلب 👍</div>');
    } else {
      const rows = lowStock.map(item => [
        '<span class="tag grey">' + esc(item.code) + '</span>',
        esc(item.name),
        num(item.qty, 'qty') + ' ' + esc(item.unit),
        item.qty <= 0
          ? '<span class="tag bad">خلص</span>'
          : '<span class="tag warn">محتاج طلب</span>',
      ]);
      stockCard = card(
        'محتاج تشتري',
        table(['الكود', 'الصنف', 'المتبقي', ''], rows),
        lowStock.length + ' صنف'
      );
    }

    html += '<div class="grid two">' + cashCard + stockCard + '</div>';

    // ---------- آخر الفواتير ----------
    const lastSales = sales.slice(-4).reverse().map(sale => [
      '<span class="tag grey">' + esc(sale.number) + '</span>',
      esc(sale.customer_name),
      num(sale.total),
      num(sale.total - sale.total_cost),
    ]);

    const lastPurchases = purchases.slice(-4).reverse().map(purchase => [
      '<span class="tag grey">' + esc(purchase.number) + '</span>',
      esc(purchase.supplier_name),
      num(purchase.total),
      num(purchase.remaining),
    ]);

    html += '<div class="grid two">' +
      card('آخر فواتير البيع',
        table(['الفاتورة', 'العميل', 'الإجمالي', 'الربح'], lastSales, { empty: 'مفيش فواتير بيع لسه' }) +
        '<div class="card-foot"><button class="btn small ghost" data-go="sale">فاتورة جديدة</button></div>') +
      card('آخر فواتير الشراء',
        table(['الفاتورة', 'المورد', 'الإجمالي', 'الباقي'], lastPurchases, { empty: 'مفيش فواتير شراء لسه' }) +
        '<div class="card-foot"><button class="btn small ghost" data-go="purchase">فاتورة جديدة</button></div>') +
    '</div>';

    view.innerHTML = html;
  },
};

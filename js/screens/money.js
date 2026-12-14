/*
  money.js — كل حركة فلوس مش فاتورة:

    تحصيل من عميل  ·  سداد لمورد  ·  مصروف  ·  تحويل بين الطرق
    تكلفة الشهر  ·  حركة الفلوس  ·  أرصدة البداية

  وقاعدة مهمة: الإيجار والمرتبات مكانهم «تكلفة الشهر» مش «مصروف»،
  عشان ميتحسبوش مرتين في الربح.
*/

window.Screens = window.Screens || {};

window.Screens.money = {
  title: 'التحصيل والفلوس',

  async render(view) {
    const [customers, suppliers, balances, collections, supplierPayments, expenses,
      operatingCosts, moneyData] = await Promise.all([
      API.get('/customers'),
      API.get('/suppliers'),
      API.get('/reports/balances'),
      API.get('/collections'),
      API.get('/supplier-payments'),
      API.get('/expenses'),
      API.get('/operating-costs'),
      API.get('/money'),
    ]);

    const customerBalance = {};
    for (const row of balances.customers) customerBalance[row.code] = row.balance;
    const supplierBalance = {};
    for (const row of balances.suppliers) supplierBalance[row.code] = row.balance;

    // التبويب اللي كان مفتوح بيفضل مفتوح بعد الحفظ (بنحفظه على الشاشة نفسها)
    const state = { tab: window.Screens.money.lastTab || 'collection' };

    view.innerHTML =
      '<div class="tabs" id="moneyTabs">' +
        '<button data-tab="collection" class="active">تحصيل</button>' +
        '<button data-tab="supplier">سداد مورد</button>' +
        '<button data-tab="expense">مصروف</button>' +
        '<button data-tab="transfer">تحويل</button>' +
        '<button data-tab="operating">تكلفة الشهر</button>' +
        '<button data-tab="movements">الحركة</button>' +
        '<button data-tab="opening">أرصدة البداية</button>' +
      '</div>' +
      '<div id="tabBox"></div>';

    const tabBox = view.querySelector('#tabBox');

    // ---------- الأدوات المشتركة ----------
    const customerOptions = customers.map(customer => ({
      value: customer.code,
      label: customer.code + ' — ' + customer.name +
        (customerBalance[customer.code] ? ' (عليه ' + money(customerBalance[customer.code]) + ')' : ''),
    }));

    const supplierOptions = suppliers.map(supplier => ({
      value: supplier.code,
      label: supplier.code + ' — ' + supplier.name +
        (supplierBalance[supplier.code] ? ' (ليه ' + money(supplierBalance[supplier.code]) + ')' : ''),
    }));

    function submitButton(label) {
      return '<button type="submit" class="btn" id="saveMoney">' + label + '</button>';
    }

    // ---------- 1) تحصيل ----------
    function collectionTab() {
      const rows = collections.slice().reverse().slice(0, 12).map(row => [
        esc(row.date),
        esc(row.customer_name),
        '<strong>' + num(row.amount) + '</strong>',
        esc(row.method),
        esc(row.note || ''),
      ]);

      return card('تحصيل من عميل',
        '<form id="collectionForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('التاريخ', '<input type="date" name="date" value="' + today() + '">') +
            field('العميل', '<select name="customer">' +
              options(customerOptions, '', 'اختار العميل') + '</select>') +
            field('المبلغ', '<input type="number" step="0.01" min="0" name="amount">') +
            field('طريقة الدفع', '<select name="method">' + options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">', 'wide') +
          '</div>' +
          '<div class="card-foot">' +
            '<button type="button" class="btn small ghost" id="fillBalance">المبلغ اللي عليه كله</button>' +
            submitButton('سجّل التحصيل') +
          '</div>' +
        '</form>' +
        '<div style="margin-top:14px">' +
          table(['التاريخ', 'العميل', 'المبلغ', 'الطريقة', 'ملاحظة'], rows, {
            empty: 'مفيش تحصيلات لسه',
            hideOnPhone: [4],
          }) +
        '</div>',
        'آخر ١٢ تحصيل'
      );
    }

    // ---------- 2) سداد مورد ----------
    function supplierTab() {
      const rows = supplierPayments.slice().reverse().slice(0, 12).map(row => [
        esc(row.date),
        esc(row.supplier_name),
        '<strong>' + num(row.amount) + '</strong>',
        esc(row.method),
        esc(row.note || ''),
      ]);

      return card('سداد لمورد',
        '<form id="supplierForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('التاريخ', '<input type="date" name="date" value="' + today() + '">') +
            field('المورد', '<select name="supplier">' +
              options(supplierOptions, '', 'اختار المورد') + '</select>') +
            field('المبلغ', '<input type="number" step="0.01" min="0" name="amount">') +
            field('طريقة الدفع', '<select name="method">' + options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">', 'wide') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">السداد بيقلّل اللي ليه عليك</span>' +
            submitButton('سجّل السداد') +
          '</div>' +
        '</form>' +
        '<div style="margin-top:14px">' +
          table(['التاريخ', 'المورد', 'المبلغ', 'الطريقة', 'ملاحظة'], rows, {
            empty: 'مفيش سداد لسه',
            hideOnPhone: [4],
          }) +
        '</div>',
        'آخر ١٢ سداد'
      );
    }

    // ---------- 3) مصروف ----------
    function expenseTab() {
      const categories = ['بنزين', 'مواصلات', 'تغليف', 'صيانة', 'أكياس', 'مصاريف متنوعة'];
      const rows = expenses.slice().reverse().slice(0, 12).map(row => [
        esc(row.date),
        esc(row.category),
        '<strong>' + num(row.amount) + '</strong>',
        esc(row.method),
        esc(row.note || ''),
      ]);

      return card('مصروف',
        '<form id="expenseForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('التاريخ', '<input type="date" name="date" value="' + today() + '">') +
            field('نوع المصروف', '<input type="text" name="category" list="categoryList" required>' +
              '<datalist id="categoryList">' +
              categories.map(c => '<option value="' + c + '">').join('') +
              '</datalist>') +
            field('المبلغ', '<input type="number" step="0.01" min="0" name="amount">') +
            field('طريقة الدفع', '<select name="method">' + options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">', 'wide') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">الإيجار والمرتبات في «تكلفة الشهر» مش هنا</span>' +
            submitButton('سجّل المصروف') +
          '</div>' +
        '</form>' +
        '<div style="margin-top:14px">' +
          table(['التاريخ', 'النوع', 'المبلغ', 'الطريقة', 'ملاحظة'], rows, {
            empty: 'مفيش مصاريف لسه',
            hideOnPhone: [4],
          }) +
        '</div>',
        'آخر ١٢ مصروف'
      );
    }

    // ---------- 4) تحويل ----------
    function transferTab() {
      const methods = methodOptions();
      return card('تحويل بين طرق الدفع',
        '<form id="transferForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('التاريخ', '<input type="date" name="date" value="' + today() + '">') +
            field('المبلغ', '<input type="number" step="0.01" min="0" name="amount">') +
            field('من', '<select name="from_method">' + options(methods, 'نقدي') + '</select>') +
            field('إلى', '<select name="to_method">' + options(methods, 'إنستا باي') + '</select>') +
            field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">', 'wide') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">التحويل مش مصروف ومش إيراد</span>' +
            submitButton('حوّل') +
          '</div>' +
        '</form>' +
        '<div class="rows" style="margin-top:14px">' +
          moneyData.accounts.map(account =>
            line(account.method, num(account.balance))).join('') +
          line('المجموع', num(moneyData.accounts.reduce((sum, a) => sum + a.balance, 0)), 'total') +
        '</div>',
        'فلوسك فين دلوقتي'
      );
    }

    // ---------- 5) تكلفة الشهر ----------
    function operatingTab() {
      const fields = [
        ['rent', 'إيجار'], ['salaries', 'مرتبات'], ['transport', 'نقل'],
        ['electricity', 'كهرباء'], ['internet', 'نت'], ['packing', 'تغليف'],
        ['ads', 'إعلانات'], ['other', 'تانية'],
      ];

      const rows = operatingCosts.slice().reverse().map(cost => [
        esc(cost.month),
        num(cost.total),
        esc(cost.method),
        esc(cost.note || ''),
      ]);

      return card('تكلفة الشهر',
        '<p class="muted" style="font-size:12.5px">صف واحد لكل شهر. دي اللي بتتحول لتكلفة على الكيلو.</p>' +
        '<form id="operatingForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('الشهر', '<input type="month" name="month" value="' + thisMonth() + '">') +
            field('تاريخ الدفع', '<input type="date" name="date" value="' + today() + '">') +
            fields.map(([name, label]) =>
              field(label, '<input type="number" step="0.01" min="0" name="' + name + '" value="0">')
            ).join('') +
            field('طريقة الدفع', '<select name="method">' + options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">') +
          '</div>' +
          '<div class="rows" style="margin-top:12px">' +
            line('إجمالي تكلفة الشهر', '<span id="operatingTotal">0.00</span>', 'total') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">بتتخصم من ربح الشهر</span>' +
            submitButton('احفظ تكلفة الشهر') +
          '</div>' +
        '</form>' +
        '<div style="margin-top:14px">' +
          table(['الشهر', 'الإجمالي', 'الطريقة', 'ملاحظة'], rows, { empty: 'مفيش تكلفة مسجلة لسه' }) +
        '</div>',
        'إيجار، مرتبات، كهرباء، نت...'
      );
    }

    // ---------- 6) الحركة ----------
    function movementsTab() {
      const rows = moneyData.movements.slice().reverse().slice(0, 40).map(movement => [
        esc(movement.date),
        esc(movement.details),
        esc(movement.method),
        (Number(movement.money_in) > 0 ? signed(movement.money_in) : ''),
        (Number(movement.money_out) > 0
          ? '<span class="num neg">−' + money(movement.money_out) + '</span>'
          : ''),
      ]);

      return card('حركة الفلوس',
        table(['التاريخ', 'البيان', 'الطريقة', 'داخل', 'خارج'], rows, {
          empty: 'مفيش حركة فلوس لسه',
          hideOnPhone: [2],
        }),
        'آخر ٤٠ حركة'
      );
    }

    // ---------- 7) أرصدة البداية ----------
    function openingTab() {
      const accounts = moneyData.accounts;

      const rows = accounts.map(account => [
        esc(account.method),
        num(account.opening),
        signed(account.money_in),
        (Number(account.money_out) > 0
          ? '<span class="num neg">−' + money(account.money_out) + '</span>'
          : ''),
        num(account.balance),
      ]);

      return card('أرصدة البداية',
        '<p class="muted" style="font-size:12.5px">الفلوس اللي كانت معاك يوم ما بدأت بالنظام. بتتكتب مرة واحدة هنا، وبتتضاف على الحركة عشان الرصيد يطلع صح. مش حركة، ومش بتحسب ربح ولا خسارة.</p>' +
        '<form id="openingForm" autocomplete="off">' +
          '<div class="form-grid">' +
            accounts.map(account =>
              field(account.method,
                '<input type="number" step="0.01" name="' + esc(account.method) + '"' +
                ' value="' + account.opening + '">')
            ).join('') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">لو الرصيد بالسالب، اكتبه بالسالب</span>' +
            submitButton('احفظ الأرصدة') +
          '</div>' +
        '</form>' +
        '<div style="margin-top:14px">' +
          table(['الطريقة', 'الافتتاحي', 'داخل', 'خارج', 'الرصيد'], rows, {
            empty: 'مفيش طرق دفع',
            hideOnPhone: [2, 3],
          }) +
        '</div>',
        'الفلوس اللي بدأت بيها'
      );
    }

    // ---------- رسم التبويب ----------
    // التبويب اللي شغال بيتزحلق لحد ما يبان، لأن التبويبات أكتر من عرض الموبايل
    function showActiveTab() {
      const active = view.querySelector('#moneyTabs button.active');
      if (active) active.scrollIntoView({ inline: 'center', block: 'nearest' });
    }

    function paint() {
      // التبويب الشغال هو اللي عليه العلامة — مش أول تبويب دايمًا
      view.querySelectorAll('#moneyTabs button').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === state.tab);
      });

      const builders = {
        collection: collectionTab,
        supplier: supplierTab,
        expense: expenseTab,
        transfer: transferTab,
        operating: operatingTab,
        movements: movementsTab,
        opening: openingTab,
      };

      tabBox.innerHTML = builders[state.tab]();
      wire();
      showActiveTab();
    }

    // ---------- ربط الفورم بالحفظ ----------
    function wire() {
      const save = view.querySelector('#saveMoney');

      // تحصيل
      if (state.tab === 'collection') {
        const form = view.querySelector('#collectionForm');

        view.querySelector('#fillBalance').addEventListener('click', () => {
          const balance = customerBalance[form.querySelector('[name="customer"]').value] || 0;
          form.querySelector('[name="amount"]').value = balance > 0 ? balance.toFixed(2) : '';
        });

        form.addEventListener('submit', event => {
          event.preventDefault();
          send(form, save, '/collections', {
            date: form.querySelector('[name="date"]').value,
            customer: form.querySelector('[name="customer"]').value,
            amount: Number(form.querySelector('[name="amount"]').value) || 0,
            method: form.querySelector('[name="method"]').value,
            note: form.querySelector('[name="note"]').value,
          }, 'اتسجل التحصيل');
        });
      }

      // سداد
      if (state.tab === 'supplier') {
        const form = view.querySelector('#supplierForm');
        form.addEventListener('submit', event => {
          event.preventDefault();
          send(form, save, '/supplier-payments', {
            date: form.querySelector('[name="date"]').value,
            supplier: form.querySelector('[name="supplier"]').value,
            amount: Number(form.querySelector('[name="amount"]').value) || 0,
            method: form.querySelector('[name="method"]').value,
            note: form.querySelector('[name="note"]').value,
          }, 'اتسجل السداد');
        });
      }

      // مصروف
      if (state.tab === 'expense') {
        const form = view.querySelector('#expenseForm');
        form.addEventListener('submit', event => {
          event.preventDefault();
          send(form, save, '/expenses', {
            date: form.querySelector('[name="date"]').value,
            category: form.querySelector('[name="category"]').value,
            amount: Number(form.querySelector('[name="amount"]').value) || 0,
            method: form.querySelector('[name="method"]').value,
            note: form.querySelector('[name="note"]').value,
          }, 'اتسجل المصروف');
        });
      }

      // تحويل
      if (state.tab === 'transfer') {
        const form = view.querySelector('#transferForm');
        form.addEventListener('submit', event => {
          event.preventDefault();
          send(form, save, '/transfers', {
            date: form.querySelector('[name="date"]').value,
            from_method: form.querySelector('[name="from_method"]').value,
            to_method: form.querySelector('[name="to_method"]').value,
            amount: Number(form.querySelector('[name="amount"]').value) || 0,
            note: form.querySelector('[name="note"]').value,
          }, 'اتحوّل المبلغ');
        });
      }

      // تكلفة الشهر
      if (state.tab === 'operating') {
        const form = view.querySelector('#operatingForm');
        const names = ['rent', 'salaries', 'transport', 'electricity', 'internet', 'packing', 'ads', 'other'];

        const totalOf = () => names.reduce((sum, name) =>
          sum + (Number(form.querySelector('[name="' + name + '"]').value) || 0), 0);

        const showTotal = () => {
          view.querySelector('#operatingTotal').textContent = money(totalOf());
        };

        const loadMonth = () => {
          const month = form.querySelector('[name="month"]').value;
          const existing = operatingCosts.find(cost => cost.month === month);
          for (const name of names) {
            form.querySelector('[name="' + name + '"]').value = existing ? existing[name] : 0;
          }
          if (existing) {
            form.querySelector('[name="date"]').value = existing.date;
            form.querySelector('[name="method"]').value = existing.method;
            form.querySelector('[name="note"]').value = existing.note || '';
          }
          showTotal();
        };

        names.forEach(name => {
          form.querySelector('[name="' + name + '"]').addEventListener('input', showTotal);
        });
        form.querySelector('[name="month"]').addEventListener('change', loadMonth);

        form.addEventListener('submit', event => {
          event.preventDefault();
          const body = { month: form.querySelector('[name="month"]').value };
          for (const name of names) {
            body[name] = Number(form.querySelector('[name="' + name + '"]').value) || 0;
          }
          body.method = form.querySelector('[name="method"]').value;
          body.date = form.querySelector('[name="date"]').value;
          body.note = form.querySelector('[name="note"]').value;
          send(form, save, '/operating-costs', body, 'اتحفظت تكلفة الشهر');
        });

        showTotal();
      }

      // أرصدة البداية
      if (state.tab === 'opening') {
        const form = view.querySelector('#openingForm');
        form.addEventListener('submit', event => {
          event.preventDefault();
          const opening = {};
          moneyData.accounts.forEach(account => {
            opening[account.method] =
              Number(form.querySelector('[name="' + account.method + '"]').value) || 0;
          });
          send(form, save, '/money/opening', { opening }, 'اتحفظت الأرصدة');
        });
      }
    }

    // ---------- الإرسال ----------
    async function send(form, button, path, body, successMessage) {
      button.disabled = true;
      button.textContent = 'بيحفظ…';
      try {
        await API.post(path, body);
        toast(successMessage);
        // نعيد تحميل الشاشة عشان الأرقام والقوايم تتحدّث
        await window.Screens.money.render(view);
      } catch (error) {
        toast(error.message, 'bad');
        button.disabled = false;
        button.textContent = 'حفظ';
      }
    }

    // ---------- التبويبات ----------
    view.querySelectorAll('#moneyTabs button').forEach(button => {
      button.addEventListener('click', () => {
        view.querySelectorAll('#moneyTabs button').forEach(b => b.classList.remove('active'));
        button.classList.add('active');
        state.tab = button.dataset.tab;
        window.Screens.money.lastTab = state.tab;
        paint();
        button.scrollIntoView({ inline: 'center', block: 'nearest' });
      });
    });

    paint();
  },
};

/*
  people.js — العملاء والموردين.

  كل واحد ليه كود ثابت (C-01 للعملاء، S-01 للموردين)، والفواتير بتتسجل بالكود.
  الكود بيتولد لوحده، وتقدر تكتبه بنفسك لو عايز.

  الرصيد بيتحسب من الفواتير والتحصيلات — مش رقم بتكتبه.
*/

window.Screens = window.Screens || {};

window.Screens.people = {
  title: 'العملاء والموردين',

  async render(view) {
    const [customers, suppliers, balances] = await Promise.all([
      API.get('/customers'),
      API.get('/suppliers'),
      API.get('/reports/balances'),
    ]);

    const customerBalance = {};
    for (const row of balances.customers) customerBalance[row.code] = row.balance;

    const supplierBalance = {};
    for (const row of balances.suppliers) supplierBalance[row.code] = row.balance;

    const state = { kind: 'customers' };

    view.innerHTML =
      '<div class="tabs" id="peopleTabs">' +
        '<button data-kind="customers" class="active">العملاء</button>' +
        '<button data-kind="suppliers">الموردين</button>' +
      '</div>' +
      '<div id="formBox"></div>' +
      '<div id="listBox"></div>';

    const formBox = view.querySelector('#formBox');
    const listBox = view.querySelector('#listBox');

    // ---------- فورم الإضافة ----------
    function paintForm() {
      const isCustomer = state.kind === 'customers';
      formBox.innerHTML = card(
        isCustomer ? 'عميل جديد' : 'مورد جديد',
        '<form id="personForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('الاسم', '<input type="text" name="name" required>') +
            field('الكود', '<input type="text" name="code" placeholder="' +
              (isCustomer ? 'C-01' : 'S-01') + ' (فاضي = يتولد لوحده)">') +
            field('التليفون', '<input type="tel" name="phone" placeholder="اختياري">') +
            field('العنوان', '<input type="text" name="address" placeholder="اختياري">') +
            field('رصيد افتتاحي', '<input type="number" step="0.01" name="opening_balance" value="0">') +
            (isCustomer
              ? field('حد الائتمان', '<input type="number" step="0.01" min="0" name="credit_limit" placeholder="اختياري">')
              : '') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">' +
              (isCustomer ? 'الرصيد الافتتاحي = اللي عليه قبل النظام' : 'الرصيد الافتتاحي = اللي ليه عليك') +
            '</span>' +
            '<button type="submit" class="btn" id="savePerson">' +
              (isCustomer ? 'ضيف العميل' : 'ضيف المورد') +
            '</button>' +
          '</div>' +
        '</form>'
      );

      formBox.querySelector('#personForm').addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.target;
        const button = formBox.querySelector('#savePerson');
        button.disabled = true;
        button.textContent = 'بيحفظ…';

        const body = {
          name: form.querySelector('[name="name"]').value.trim(),
          code: form.querySelector('[name="code"]').value.trim().toUpperCase() || undefined,
          phone: form.querySelector('[name="phone"]').value.trim() || undefined,
          address: form.querySelector('[name="address"]').value.trim() || undefined,
          opening_balance: Number(form.querySelector('[name="opening_balance"]').value) || 0,
        };
        if (isCustomer) {
          const limit = Number(form.querySelector('[name="credit_limit"]').value);
          body.credit_limit = limit > 0 ? limit : undefined;
        }

        try {
          const saved = await API.post('/' + state.kind, body);
          toast('اتضاف ' + saved.code + ' — ' + saved.name);
          await refresh();
        } catch (error) {
          toast(error.message, 'bad');
          button.disabled = false;
          button.textContent = isCustomer ? 'ضيف العميل' : 'ضيف المورد';
        }
      });
    }

    // ---------- القايمة ----------
    function paintList() {
      if (state.kind === 'customers') {
        const rows = customers.map(customer => {
          const balance = customerBalance[customer.code] || 0;
          const overLimit = customer.credit_limit && balance > customer.credit_limit;
          return [
            '<span class="tag grey">' + esc(customer.code) + '</span>',
            esc(customer.name),
            customer.phone ? '<span class="num">' + esc(customer.phone) + '</span>' : '<span class="muted">—</span>',
            (balance > 0.009 ? '<strong>' + signed(balance) + '</strong>' : signed(balance)),
            customer.credit_limit ? num(customer.credit_limit) : '<span class="muted">—</span>',
            overLimit ? '<span class="tag bad">عدّى الحد</span>' : '<span class="tag ok">تمام</span>',
          ];
        });

        listBox.innerHTML = card(
          'العملاء',
          table(['الكود', 'الاسم', 'التليفون', 'عليه', 'حد الائتمان', ''], rows, {
            empty: 'مفيش عملاء لسه',
            foot: ['المجموع', '', '', money(balances.total_receivable), '', ''],
            hideOnPhone: [2],
          }),
          customers.length + ' عميل'
        );
      } else {
        const rows = suppliers.map(supplier => {
          const balance = supplierBalance[supplier.code] || 0;
          return [
            '<span class="tag grey">' + esc(supplier.code) + '</span>',
            esc(supplier.name),
            supplier.phone ? '<span class="num">' + esc(supplier.phone) + '</span>' : '<span class="muted">—</span>',
            (balance > 0.009 ? '<strong>' + signed(balance) + '</strong>' : signed(balance)),
          ];
        });

        listBox.innerHTML = card(
          'الموردين',
          table(['الكود', 'الاسم', 'التليفون', 'ليه'], rows, {
            empty: 'مفيش موردين لسه',
            foot: ['المجموع', '', '', money(balances.total_payable)],
            hideOnPhone: [2],
          }),
          suppliers.length + ' مورد'
        );
      }
    }

    async function refresh() {
      const fresh = await Promise.all([
        API.get('/customers'),
        API.get('/suppliers'),
        API.get('/reports/balances'),
      ]);
      customers.length = 0;
      customers.push(...fresh[0]);
      suppliers.length = 0;
      suppliers.push(...fresh[1]);
      for (const key in customerBalance) delete customerBalance[key];
      for (const row of fresh[2].customers) customerBalance[row.code] = row.balance;
      for (const key in supplierBalance) delete supplierBalance[key];
      for (const row of fresh[2].suppliers) supplierBalance[row.code] = row.balance;
      paintForm();
      paintList();
    }

    view.querySelectorAll('#peopleTabs button').forEach(button => {
      button.addEventListener('click', () => {
        view.querySelectorAll('#peopleTabs button').forEach(b => b.classList.remove('active'));
        button.classList.add('active');
        state.kind = button.dataset.kind;
        paintForm();
        paintList();
      });
    });

    paintForm();
    paintList();
  },
};

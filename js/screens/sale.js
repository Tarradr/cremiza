/*
  sale.js — شاشة فاتورة البيع.

  الفاتورة بتتبني على الشاشة الأول، وانت شايف الإجمالي بيتحرك،
  ولما تدوس «حفظ» بتتبعت للسيرفر مرة واحدة.

  السعر بيتكتب في كل فاتورة (مش سعر ثابت على الصنف)، لأن أسعارك يوم بيوم.
  والسيرفر هو اللي بيحسب التكلفة والربح بالـ FIFO — الواجهة مش بتحسب ربح.
*/

window.Screens = window.Screens || {};

window.Screens.sale = {
  title: 'فاتورة بيع',

  async render(view) {
    const [items, customers, balances, stock, reps] = await Promise.all([
      API.get('/items'),
      API.get('/customers'),
      API.get('/reports/balances'),
      API.get('/stock'),
      API.get('/reps'),
    ]);

    if (items.length === 0) {
      view.innerHTML = card('فاتورة بيع', notice(
        'مفيش أصناف لسه. ضيف الأصناف الأول وبعدين ابقى تعالى هنا.',
        'warn'
      ) + '<div class="card-foot"><button class="btn" data-go="items">الأصناف</button></div>');
      return;
    }

    if (customers.length === 0) {
      view.innerHTML = card('فاتورة بيع', notice(
        'مفيش عملاء لسه. ضيف عميل الأول عشان الفاتورة تتحسب على حسابه.',
        'warn'
      ) + '<div class="card-foot"><button class="btn" data-go="people">العملاء والموردين</button></div>');
      return;
    }

    // رصيد كل عميل، والكمية المتاحة من كل صنف — بنستخدمهم في التنبيهات
    const customerBalance = {};
    for (const row of balances.customers) customerBalance[row.code] = row.balance;

    const available = {};
    for (const row of stock) available[row.code] = row.qty;

    const itemByCode = {};
    for (const item of items) itemByCode[item.code] = item;

    const customerOptions = customers.map(customer => ({
      value: customer.code,
      label: customer.code + ' — ' + customer.name,
    }));

    const itemOptions = items.map(item => ({
      value: item.code,
      label: item.code + ' — ' + item.name,
    }));

    view.innerHTML =
      card('فاتورة بيع جديدة',
        '<form id="saleForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('التاريخ', '<input type="date" name="date" value="' + today() + '" required>') +
            '<div class="field"><label>العميل</label>' +
              '<select name="customer" required>' +
              options(customerOptions, '', 'اختار العميل') + '</select>' +
              '<span class="line-hint" id="customerHint"></span>' +
            '</div>' +
            field('المندوب', '<select name="rep">' + options(
              reps.map(rep => ({ value: rep.code, label: rep.code + ' — ' + rep.name })),
              '', 'من غير مندوب') + '</select>') +
            field('طريقة الدفع', '<select name="method">' +
              options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظات', '<input type="text" name="notes" placeholder="اختياري">') +
          '</div>' +

          '<div class="card-head" style="margin-top:16px">' +
            '<h2>البنود</h2>' +
            '<button type="button" class="btn small ghost" id="addLine">+ ضيف صنف</button>' +
          '</div>' +
          '<div class="lines" id="lines"></div>' +

          '<div class="form-grid" style="margin-top:14px">' +
            field('خصم على الفاتورة', '<input type="number" step="0.01" min="0" name="discount" value="0">') +
            field('نقل محمّل على العميل', '<input type="number" step="0.01" min="0" name="shipping" value="0">') +
            field('المدفوع دلوقتي', '<input type="number" step="0.01" min="0" name="paid_amount" value="0">') +
            field('', '<button type="button" class="btn ghost block small" id="payAll">يدفع الكل</button>') +
          '</div>' +

          '<div class="rows narrow" style="margin-top:14px">' +
            line('إجمالي البضاعة', '<span id="goodsTotal">0.00</span>') +
            line('الإجمالي بعد الخصم والنقل', '<span id="grandTotal">0.00</span>', 'total') +
            line('الباقي على العميل', '<span id="dueTotal">0.00</span>') +
          '</div>' +

          '<div id="warnings" style="margin-top:10px;display:grid;gap:6px"></div>' +
          '<div id="formError" style="margin-top:10px"></div>' +

          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">التكلفة والربح بيتحسبوا في السيرفر بالـ FIFO</span>' +
            '<button type="submit" class="btn" id="saveButton">حفظ الفاتورة</button>' +
          '</div>' +
        '</form>'
      ) +
      '<div id="result"></div>';

    const form = view.querySelector('#saleForm');
    const linesBox = view.querySelector('#lines');
    const warnings = view.querySelector('#warnings');

    // ---------- إضافة بند ----------
    function addLine(itemCode, quantity, price) {
      const row = document.createElement('div');
      row.className = 'line-row';
      row.innerHTML =
        '<div class="field f-name">' +
          '<label>الصنف</label>' +
          '<select class="item-select">' + options(itemOptions, itemCode || '', 'اختار الصنف') + '</select>' +
        '</div>' +
        '<div class="field f-qty">' +
          '<label>الكمية</label>' +
          '<div style="display:flex; gap:6px">' +
            '<input type="number" class="qty-in" step="0.001" min="0" value="' + (quantity || '') + '">' +
            '<select class="unit-select" style="max-width:104px"></select>' +
          '</div>' +
        '</div>' +
        '<div class="field f-price">' +
          '<label>سعر الوحدة</label>' +
          '<input type="number" class="price-in" step="0.01" min="0" value="' + (price || '') + '">' +
        '</div>' +
        '<div class="field f-sum">' +
          '<label>الإجمالي</label>' +
          '<div class="line-sum num">0.00</div>' +
          '<span class="line-hint"></span>' +
        '</div>' +
        '<button type="button" class="icon-btn f-del" title="امسح البند">×</button>';

      linesBox.appendChild(row);

      row.querySelector('.f-del').addEventListener('click', () => {
        if (linesBox.children.length > 1) {
          row.remove();
        } else {
          // آخر بند مش بنمسحه، بنفضيه
          row.querySelector('.item-select').value = '';
          row.querySelector('.qty-in').value = '';
          row.querySelector('.price-in').value = '';
        }
        recalc();
      });

      row.querySelector('.item-select').addEventListener('change', () => {
        const item = itemByCode[row.querySelector('.item-select').value];
        fillUnitSelect(row.querySelector('.unit-select'), item);
        const priceInput = row.querySelector('.price-in');
        // بنحط سعر البيع المقترح لو الخانة فاضية
        if (item && !priceInput.value && item.sale_price) {
          priceInput.value = item.sale_price;
        }
        recalc();
      });

      fillUnitSelect(row.querySelector('.unit-select'), itemByCode[itemCode || '']);
      row.querySelectorAll('input').forEach(input => input.addEventListener('input', recalc));
      row.querySelector('.unit-select').addEventListener('change', recalc);
      recalc();
    }

    // ---------- الحساب على الشاشة ----------
    function recalc() {
      const rows = Array.from(linesBox.children);
      let goods = 0;
      const usedByItem = {};

      rows.forEach(row => {
        const code = row.querySelector('.item-select').value;
        const quantity = Number(row.querySelector('.qty-in').value) || 0;
        const price = Number(row.querySelector('.price-in').value) || 0;
        const sum = quantity * price;

        row.querySelector('.line-sum').textContent = money(sum);
        goods += sum;

        const hint = row.querySelector('.f-sum .line-hint');
        if (code) {
          const item = itemByCode[code] || {};
          const factor = lineFactor(item, row.querySelector('.unit-select').value);
          usedByItem[code] = (usedByItem[code] || 0) + quantity * factor;
          const left = available[code] || 0;
          hint.textContent = 'المتاح: ' + qty(left) + ' ' + (item.unit || '');
        } else {
          hint.textContent = '';
        }
      });

      const discount = Number(form.discount.value) || 0;
      const shipping = Number(form.shipping.value) || 0;
      const paid = Number(form.paid_amount.value) || 0;

      const total = goods - discount + shipping;
      form.querySelector('#goodsTotal').textContent = money(goods);
      form.querySelector('#grandTotal').textContent = money(total);
      form.querySelector('#dueTotal').textContent = money(Math.max(total - paid, 0));

      // ---------- التنبيهات ----------
      const notes = [];

      for (const code in usedByItem) {
        if (usedByItem[code] > (available[code] || 0) + 0.000001) {
          const item = itemByCode[code] || {};
          notes.push(notice(
            'الكمية في «' + esc(item.name || code) + '» أكبر من الموجود في المخزن. ' +
            'المتاح ' + qty(available[code] || 0) + ' والمطلوب ' + qty(usedByItem[code]) + '.',
            'bad'
          ));
        }
      }

      if (paid > total + 0.009) {
        notes.push(notice('المدفوع أكبر من إجمالي الفاتورة.', 'bad'));
      }

      const customerCode = form.customer.value;
      const customer = customers.find(c => c.code === customerCode);

      // رصيد العميل وحد الائتمان تحت اسمه
      const customerHint = view.querySelector('#customerHint');
      if (customer) {
        const parts = [];
        const balance = customerBalance[customerCode] || 0;
        if (balance) parts.push('عليه ' + money(balance) + ' ' + CURRENCY);
        if (customer.credit_limit) parts.push('حد الائتمان ' + money(customer.credit_limit));
        customerHint.textContent = parts.join(' · ');
      } else {
        customerHint.textContent = '';
      }
      if (customer && customer.credit_limit) {
        const after = (customerBalance[customerCode] || 0) + Math.max(total - paid, 0);
        if (after > customer.credit_limit) {
          notes.push(notice(
            'العميل هيعدّي حد الائتمان: هيبقى عليه ' + money(after) +
            ' والحد ' + money(customer.credit_limit) + '. القرار قرارك.',
            'warn'
          ));
        }
      }

      warnings.innerHTML = notes.join('');
    }

    // ---------- الأزرار ----------
    view.querySelector('#addLine').addEventListener('click', () => addLine());
    view.querySelector('#payAll').addEventListener('click', () => {
      const goods = Number(form.querySelector('#grandTotal').textContent.replace(/,/g, '')) || 0;
      form.paid_amount.value = goods.toFixed(2);
      recalc();
    });

    form.addEventListener('input', event => {
      if (event.target.name === 'customer') recalc();
    });
    form.discount.addEventListener('input', recalc);
    form.shipping.addEventListener('input', recalc);
    form.paid_amount.addEventListener('input', recalc);
    form.customer.addEventListener('change', recalc);

    // ---------- الحفظ ----------
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const errorBox = view.querySelector('#formError');
      errorBox.innerHTML = '';

      const lines = Array.from(linesBox.children)
        .map(row => ({
          item: row.querySelector('.item-select').value,
          qty: Number(row.querySelector('.qty-in').value) || 0,
          unit_price: Number(row.querySelector('.price-in').value) || 0,
          unit: row.querySelector('.unit-select').value || null,
        }))
        .filter(line => line.item && line.qty > 0 && line.unit_price > 0);

      if (!form.customer.value) {
        errorBox.innerHTML = notice('اختار العميل الأول.', 'bad');
        return;
      }
      if (lines.length === 0) {
        errorBox.innerHTML = notice('الفاتورة مفيهاش أي بند كامل (صنف + كمية + سعر).', 'bad');
        return;
      }

      const button = view.querySelector('#saveButton');
      button.disabled = true;
      button.textContent = 'بيحفظ…';

      try {
        const saved = await API.post('/sales', {
          date: form.date.value,
          customer: form.customer.value,
          // ملحوظة: form.method مش بتنفع — اسمها محجوز في المتصفح، عشان كده بنقراها بالاسم
          method: form.querySelector('[name="method"]').value,
          discount: Number(form.discount.value) || 0,
          shipping: Number(form.shipping.value) || 0,
          paid_amount: Number(form.paid_amount.value) || 0,
          rep: form.querySelector('[name="rep"]').value,
          notes: form.notes.value,
          lines,
        });

        showResult(view, saved);
        toast('اتحفظت الفاتورة ' + saved.number);

        // نفضّي الفاتورة للي بعدها، ونحدّث المتاح بعد البيع
        form.reset();
        form.date.value = today();
        linesBox.innerHTML = '';
        addLine();
        for (const line of lines) {
          available[line.item] = (available[line.item] || 0) - line.qty;
        }
        recalc();
      } catch (error) {
        errorBox.innerHTML = notice('مش اتحفظت: ' + esc(error.message), 'bad');
        toast(error.message, 'bad');
      } finally {
        button.disabled = false;
        button.textContent = 'حفظ الفاتورة';
      }
    });

    addLine();
    recalc();
  },
};

// كارت النتيجة بعد الحفظ
function showResult(view, sale) {
  const rows = sale.lines.map(line => [
    '<span class="tag grey">' + esc(line.item_code) + '</span>',
    esc(line.item_name),
    num(line.qty, 'qty'),
    num(line.unit_price),
    num(line.qty * line.unit_price),
  ]);

  const html = card(
    'اتحفظت — ' + sale.number,
    table(['الكود', 'الصنف', 'الكمية', 'السعر', 'الإجمالي'], rows) +
    '<div class="rows narrow" style="margin-top:10px">' +
      line('إجمالي الفاتورة', num(sale.total)) +
      line('المدفوع', num(sale.paid_amount)) +
      line('الباقي على ' + sale.customer_name, num(sale.remaining)) +
      line('تكلفة البضاعة (FIFO)', num(sale.total_cost)) +
      line('الربح', num(sale.profit), 'total') +
    '</div>' +
    '<div class="card-foot">' +
      '<button class="btn small" data-print="sale/' + sale.id + '">اطبع الفاتورة</button>' +
      '<button class="btn small ghost" data-go="invoices">كل الفواتير</button>' +
      '<button class="btn small ghost" data-go="sale">فاتورة تانية</button>' +
    '</div>',
    sale.customer_code + ' — ' + sale.date
  );

  const box = view.querySelector('#result');
  box.innerHTML = html;
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

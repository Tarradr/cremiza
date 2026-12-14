/*
  docs.js — عروض الأسعار وأوامر الشراء.

  الاتنين مستندات «نية»: مش بيحركوا مخزن ولا فلوس.
      عرض سعر  → لما العميل يوافق، بيتحول فاتورة بيع.
      أمر شراء → لما البضاعة توصل، بيتحول فاتورة شراء.

  التحويل بيفتح الفاتورة بنفس البنود والأسعار، وانت بتحدد المدفوع والنقل.
*/

window.Screens = window.Screens || {};

window.Screens.docs = {
  title: 'العروض والأوامر',

  async render(view) {
    const state = { tab: window.Screens.docs.lastTab || 'quotation' };

    view.innerHTML =
      '<div class="tabs" id="docTabs">' +
        '<button data-tab="quotation">عرض سعر</button>' +
        '<button data-tab="order">أمر شراء</button>' +
      '</div>' +
      '<div id="docBox"></div>';

    const box = view.querySelector('#docBox');

    // كتالوج الأصناف بالكود — عشان الوحدات والسعر المقترح
    const itemByCode = {};
    function setItems(list) {
      for (const item of list) itemByCode[item.code] = item;
    }

    // ---------- محرر البنود ----------
    function lineRowHTML(itemOptions, withSacks) {
      return '<div class="line-row' + (withSacks ? ' buy' : '') + '">' +
        '<div class="field f-name"><label>الصنف</label>' +
          '<select class="item-select">' + options(itemOptions, '', 'اختار الصنف') + '</select></div>' +
        '<div class="field f-qty"><label>الكمية</label>' +
          '<div style="display:flex; gap:6px">' +
            '<input type="number" class="qty-in" step="0.001" min="0">' +
            '<select class="unit-select" style="max-width:104px"></select>' +
          '</div></div>' +
        '<div class="field f-price"><label>السعر</label>' +
          '<input type="number" class="price-in" step="0.01" min="0"></div>' +
        (withSacks
          ? '<div class="field f-sacks"><label>الشكاير</label>' +
              '<input type="number" class="sacks-in" step="1" min="0" placeholder="اختياري"></div>' +
            '<div class="field f-expiry"><label>الانتهاء</label>' +
              '<input type="date" class="expiry-in"></div>'
          : '') +
        '<div class="field f-sum"><label>الإجمالي</label>' +
          '<div class="line-sum num">0.00</div></div>' +
        '<button type="button" class="icon-btn f-del" title="امسح البند">×</button>' +
      '</div>';
    }

    function wireLines(container, totalBox) {
      const recalc = () => {
        let total = 0;
        container.querySelectorAll('.line-row').forEach(row => {
          const qty = Number(row.querySelector('.qty-in').value) || 0;
          const price = Number(row.querySelector('.price-in').value) || 0;
          row.querySelector('.line-sum').textContent = money(qty * price);
          total += qty * price;
        });
        totalBox.textContent = money(total);
      };

      container.querySelectorAll('.line-row').forEach(row => {
        // وحدة البند: وحدة المخزن أو الوحدة الكبيرة
        const itemSelect = row.querySelector('.item-select');
        const unitSelect = row.querySelector('.unit-select');
        const syncUnits = () => fillUnitSelect(unitSelect, itemByCode[itemSelect.value]);
        syncUnits();
        itemSelect.addEventListener('change', () => {
          syncUnits();
          recalc();
        });
        row.querySelectorAll('input').forEach(input => input.addEventListener('input', recalc));
        row.querySelector('.f-del').addEventListener('click', () => {
          if (container.querySelectorAll('.line-row').length > 1) row.remove();
          recalc();
        });
      });

      recalc();
    }

    function readLines(container, withSacks) {
      const lines = [];
      container.querySelectorAll('.line-row').forEach(row => {
        const item = row.querySelector('.item-select').value;
        const qty = Number(row.querySelector('.qty-in').value) || 0;
        const unit_price = Number(row.querySelector('.price-in').value) || 0;
        if (!item || qty <= 0 || unit_price <= 0) return;
        const line = { item, qty, unit_price,
                       unit: row.querySelector('.unit-select').value || null };
        if (withSacks) {
          const sacks = Number(row.querySelector('.sacks-in').value) || 0;
          if (sacks > 0) line.sacks = sacks;
          const expiry = row.querySelector('.expiry-in').value;
          if (expiry) line.expiry = expiry;
        }
        lines.push(line);
      });
      return lines;
    }

    // ---------- تبويب عرض السعر ----------
    async function quotationTab() {
      const [items, customers, quotations] = await Promise.all([
        API.get('/items'),
        API.get('/customers'),
        API.get('/quotations'),
      ]);
      setItems(items);

      const itemOptions = items.map(item => ({
        value: item.code, label: item.code + ' — ' + item.name,
      }));
      const customerOptions = customers.map(customer => ({
        value: customer.code, label: customer.code + ' — ' + customer.name,
      }));

      const open = quotations.filter(doc => doc.status === 'open');
      const rows = quotations.slice(0, 20).map(doc => ({
        click: doc.id,
        cells: [
          '<span class="tag grey">' + esc(doc.number) + '</span>' +
            '<span class="line-hint">' + esc(doc.date) + '</span>',
          esc(doc.customer_name),
          money(doc.total),
          doc.status === 'converted'
            ? '<span class="tag ok">اتحول فاتورة</span>'
            : (doc.status === 'cancelled'
              ? '<span class="tag bad">ملغي</span>'
              : '<span class="tag warn">مفتوح</span>'),
        ],
      }));

      box.innerHTML =
        card('عرض سعر جديد',
          '<div class="form-grid">' +
            field('العميل', '<select id="qCustomer">' + options(customerOptions) + '</select>') +
            field('التاريخ', '<input type="date" id="qDate" value="' + today() + '">') +
            field('ساري لحد', '<input type="date" id="qValid">') +
            field('ملاحظة', '<input type="text" id="qNote" placeholder="اختياري">') +
          '</div>' +
          '<div class="card-sub">البنود</div>' +
          '<div id="qLines"></div>' +
          '<button class="btn small ghost" id="qAddLine" style="margin-top:8px">+ ضيف بند</button>' +
          '<div class="rows narrow" style="margin-top:12px">' +
            line('الإجمالي', '<span id="qTotal">0.00</span>', 'total') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">العرض مش بيحرك مخزن ولا فلوس</span>' +
            '<button class="btn" id="qSave">احفظ العرض</button>' +
          '</div>',
          'السعر اللي هتقوله للعميل') +
        card('العروض',
          table(['العرض', 'العميل', 'الإجمالي', 'الحالة'], rows, {
            empty: 'مفيش عروض لسه',
          }) +
          (open.length ? '<p class="muted" style="font-size:12.5px;margin-top:8px">دوس على أي عرض مفتوح عشان تحوله فاتورة أو تلغيه.</p>' : ''),
          'آخر ٢٠ عرض') +
        '<div id="qDetail"></div>';

      const linesBox = view.querySelector('#qLines');
      const totalBox = view.querySelector('#qTotal');
      linesBox.innerHTML = lineRowHTML(itemOptions, false);
      wireLines(linesBox, totalBox);

      view.querySelector('#qAddLine').addEventListener('click', () => {
        linesBox.insertAdjacentHTML('beforeend', lineRowHTML(itemOptions, false));
        wireLines(linesBox, totalBox);
      });

      view.querySelector('#qSave').addEventListener('click', async event => {
        const button = event.currentTarget;
        const lines = readLines(linesBox, false);
        if (!lines.length) { toast('اكتب بند واحد على الأقل', 'bad'); return; }
        button.disabled = true;
        button.textContent = 'بيحفظ…';
        try {
          const doc = await API.post('/quotations', {
            date: view.querySelector('#qDate').value,
            customer: view.querySelector('#qCustomer').value,
            valid_until: view.querySelector('#qValid').value || null,
            notes: view.querySelector('#qNote').value,
            lines,
          });
          toast('اتحفظ العرض ' + doc.number);
          await window.Screens.docs.render(view);
        } catch (error) {
          toast(error.message, 'bad');
          button.disabled = false;
          button.textContent = 'احفظ العرض';
        }
      });

      // تفاصيل عرض + تحويله لفاتورة
      box.querySelectorAll('tr[data-click]').forEach(row => {
        row.addEventListener('click', async () => {
          const detail = view.querySelector('#qDetail');
          detail.innerHTML = loading('بيجيب العرض…');
          try {
            const doc = await API.get('/quotations/get', { id: row.dataset.click });
            const lines = doc.lines.map(line => [
              '<span class="tag grey">' + esc(line.item_code) + '</span>',
              esc(line.item_name),
              num(line.qty, 'qty'),
              num(line.unit_price),
              num(line.qty * line.unit_price),
            ]);

            const canConvert = doc.status === 'open';
            detail.innerHTML = card('عرض ' + doc.number,
              table(['الكود', 'الصنف', 'الكمية', 'السعر', 'الإجمالي'], lines) +
              '<div class="rows narrow" style="margin-top:10px">' +
                line('الإجمالي', num(doc.total), 'total') +
              '</div>' +
              '<div class="card-foot" style="margin-top:10px">' +
                '<span class="muted" style="font-size:12.5px">اطبعه وابعته للعميل</span>' +
                '<button class="btn small ghost" data-print="quotation/' + doc.id + '">' +
                  'اطبع العرض</button>' +
              '</div>' +
              (canConvert
                ? '<div class="form-grid" style="margin-top:12px">' +
                    field('المدفوع', '<input type="number" id="qPaid" step="0.01" min="0" value="0">') +
                    field('طريقة الدفع', '<select id="qMethod">' + options(methodOptions(), 'نقدي') + '</select>') +
                  '</div>' +
                  '<div class="card-foot">' +
                    '<button class="btn small ghost" id="qCancel">الغي العرض</button>' +
                    '<button class="btn" id="qConvert">حوّله فاتورة بيع</button>' +
                  '</div>'
                : '<p class="muted" style="font-size:12.5px">العرض ده مقفول — مفيش تحويل.</p>'),
              doc.customer_code + ' — ' + doc.customer_name
            );

            const convert = detail.querySelector('#qConvert');
            if (convert) {
              convert.addEventListener('click', async () => {
                convert.disabled = true;
                convert.textContent = 'بيحول…';
                try {
                  const sale = await API.post('/quotations/convert', {
                    id: doc.id,
                    paid_amount: Number(detail.querySelector('#qPaid').value) || 0,
                    method: detail.querySelector('#qMethod').value,
                  });
                  toast('اتعملت فاتورة ' + sale.number);
                  await window.Screens.docs.render(view);
                } catch (error) {
                  toast(error.message, 'bad');
                  convert.disabled = false;
                  convert.textContent = 'حوّله فاتورة بيع';
                }
              });

              detail.querySelector('#qCancel').addEventListener('click', async () => {
                try {
                  await API.post('/quotations/cancel', { id: doc.id });
                  toast('اتلغى العرض');
                  await window.Screens.docs.render(view);
                } catch (error) {
                  toast(error.message, 'bad');
                }
              });
            }
          } catch (error) {
            detail.innerHTML = failed(error);
          }
        });
      });
    }

    // ---------- تبويب أمر الشراء ----------
    async function orderTab() {
      const [items, suppliers, orders] = await Promise.all([
        API.get('/items'),
        API.get('/suppliers'),
        API.get('/purchase-orders'),
      ]);
      setItems(items);

      const itemOptions = items.map(item => ({
        value: item.code, label: item.code + ' — ' + item.name,
      }));
      const supplierOptions = suppliers.map(supplier => ({
        value: supplier.code, label: supplier.code + ' — ' + supplier.name,
      }));

      const rows = orders.slice(0, 20).map(doc => ({
        click: doc.id,
        cells: [
          '<span class="tag grey">' + esc(doc.number) + '</span>' +
            '<span class="line-hint">' + esc(doc.date) + '</span>',
          esc(doc.supplier_name),
          money(doc.total),
          doc.status === 'converted'
            ? '<span class="tag ok">اتحول فاتورة</span>'
            : (doc.status === 'cancelled'
              ? '<span class="tag bad">ملغي</span>'
              : '<span class="tag warn">مفتوح</span>'),
        ],
      }));

      box.innerHTML =
        card('أمر شراء جديد',
          '<div class="form-grid">' +
            field('المورد', '<select id="oSupplier">' + options(supplierOptions) + '</select>') +
            field('التاريخ', '<input type="date" id="oDate" value="' + today() + '">') +
            field('ملاحظة', '<input type="text" id="oNote" placeholder="اختياري">') +
          '</div>' +
          '<div class="card-sub">البنود</div>' +
          '<div id="oLines"></div>' +
          '<button class="btn small ghost" id="oAddLine" style="margin-top:8px">+ ضيف بند</button>' +
          '<div class="rows narrow" style="margin-top:12px">' +
            line('الإجمالي', '<span id="oTotal">0.00</span>', 'total') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">الأمر مش بيحرك مخزن ولا فلوس</span>' +
            '<button class="btn" id="oSave">احفظ الأمر</button>' +
          '</div>',
          'اللي هتطلبه من المورد') +
        card('أوامر الشراء',
          table(['الأمر', 'المورد', 'الإجمالي', 'الحالة'], rows, {
            empty: 'مفيش أوامر لسه',
          }),
          'آخر ٢٠ أمر') +
        '<div id="oDetail"></div>';

      const linesBox = view.querySelector('#oLines');
      const totalBox = view.querySelector('#oTotal');
      linesBox.innerHTML = lineRowHTML(itemOptions, true);
      wireLines(linesBox, totalBox);

      view.querySelector('#oAddLine').addEventListener('click', () => {
        linesBox.insertAdjacentHTML('beforeend', lineRowHTML(itemOptions, true));
        wireLines(linesBox, totalBox);
      });

      view.querySelector('#oSave').addEventListener('click', async event => {
        const button = event.currentTarget;
        const lines = readLines(linesBox, true);
        if (!lines.length) { toast('اكتب بند واحد على الأقل', 'bad'); return; }
        button.disabled = true;
        button.textContent = 'بيحفظ…';
        try {
          const doc = await API.post('/purchase-orders', {
            date: view.querySelector('#oDate').value,
            supplier: view.querySelector('#oSupplier').value,
            notes: view.querySelector('#oNote').value,
            lines,
          });
          toast('اتحفظ الأمر ' + doc.number);
          await window.Screens.docs.render(view);
        } catch (error) {
          toast(error.message, 'bad');
          button.disabled = false;
          button.textContent = 'احفظ الأمر';
        }
      });

      box.querySelectorAll('tr[data-click]').forEach(row => {
        row.addEventListener('click', async () => {
          const detail = view.querySelector('#oDetail');
          detail.innerHTML = loading('بيجيب الأمر…');
          try {
            const doc = await API.get('/purchase-orders/get', { id: row.dataset.click });
            const lines = doc.lines.map(line => [
              '<span class="tag grey">' + esc(line.item_code) + '</span>',
              esc(line.item_name),
              num(line.qty, 'qty'),
              num(line.unit_price),
              num(line.qty * line.unit_price),
            ]);

            const canConvert = doc.status === 'open';
            detail.innerHTML = card('أمر شراء ' + doc.number,
              table(['الكود', 'الصنف', 'الكمية', 'السعر', 'الإجمالي'], lines) +
              '<div class="rows narrow" style="margin-top:10px">' +
                line('الإجمالي', num(doc.total), 'total') +
              '</div>' +
              (canConvert
                ? '<div class="form-grid" style="margin-top:12px">' +
                    field('المدفوع', '<input type="number" id="oPaid" step="0.01" min="0" value="0">') +
                    field('طريقة الدفع', '<select id="oMethod">' + options(methodOptions(), 'نقدي') + '</select>') +
                    field('نقل', '<input type="number" id="oShipping" step="0.01" min="0" value="0">') +
                    field('تغليف', '<input type="number" id="oPackaging" step="0.01" min="0" value="0">') +
                  '</div>' +
                  '<div class="card-foot">' +
                    '<button class="btn small ghost" id="oCancel">الغي الأمر</button>' +
                    '<button class="btn" id="oConvert">حوّله فاتورة شراء</button>' +
                  '</div>'
                : '<p class="muted" style="font-size:12.5px">الأمر ده مقفول — مفيش تحويل.</p>'),
              doc.supplier_code + ' — ' + doc.supplier_name
            );

            const convert = detail.querySelector('#oConvert');
            if (convert) {
              convert.addEventListener('click', async () => {
                convert.disabled = true;
                convert.textContent = 'بيحول…';
                try {
                  const purchase = await API.post('/purchase-orders/convert', {
                    id: doc.id,
                    paid_amount: Number(detail.querySelector('#oPaid').value) || 0,
                    method: detail.querySelector('#oMethod').value,
                    shipping: Number(detail.querySelector('#oShipping').value) || 0,
                    packaging: Number(detail.querySelector('#oPackaging').value) || 0,
                  });
                  toast('اتعملت فاتورة ' + purchase.number);
                  await window.Screens.docs.render(view);
                } catch (error) {
                  toast(error.message, 'bad');
                  convert.disabled = false;
                  convert.textContent = 'حوّله فاتورة شراء';
                }
              });

              detail.querySelector('#oCancel').addEventListener('click', async () => {
                try {
                  await API.post('/purchase-orders/cancel', { id: doc.id });
                  toast('اتلغى الأمر');
                  await window.Screens.docs.render(view);
                } catch (error) {
                  toast(error.message, 'bad');
                }
              });
            }
          } catch (error) {
            detail.innerHTML = failed(error);
          }
        });
      });
    }

    // ---------- الرسم ----------
    async function paint() {
      view.querySelectorAll('#docTabs button').forEach(button => {
        button.classList.toggle('active', button.dataset.tab === state.tab);
      });
      box.innerHTML = loading();
      try {
        await (state.tab === 'quotation' ? quotationTab() : orderTab());
      } catch (error) {
        box.innerHTML = failed(error);
      }
    }

    view.querySelectorAll('#docTabs button').forEach(button => {
      button.addEventListener('click', () => {
        state.tab = button.dataset.tab;
        window.Screens.docs.lastTab = state.tab;
        paint();
      });
    });

    await paint();
  },
};

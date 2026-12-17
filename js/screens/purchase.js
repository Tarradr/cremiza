/*
  purchase.js — شاشة فاتورة الشراء.

  أهم رقم في الشاشة دي هو «تكلفة الكيلو النهائية»:
      سعر الكيلو في الفاتورة + (نقل + تغليف + مصاريف ÷ إجمالي الكيلوات)
  وده اللي الربح بيتحسب عليه بعدين، عشان كده بيتعرض وانت لسه بتكتب.

  وكل بند بيكوّن باتش برقمه، والمخزن بيتحسب من الباتشات.
*/

window.Screens = window.Screens || {};

window.Screens.purchase = {
  title: 'فاتورة شراء',

  async render(view) {
    const [items, suppliers, balances] = await Promise.all([
      API.get('/items'),
      API.get('/suppliers'),
      API.get('/reports/balances'),
    ]);

    if (items.length === 0) {
      view.innerHTML = card('فاتورة شراء', notice(
        'مفيش أصناف لسه. ضيف الأصناف الأول وبعدين ابقى تعالى هنا.', 'warn'
      ) + '<div class="card-foot"><button class="btn" data-go="items">الأصناف</button></div>');
      return;
    }

    if (suppliers.length === 0) {
      view.innerHTML = card('فاتورة شراء', notice(
        'مفيش موردين لسه. ضيف المورد اللي بتشتري منه الأول.', 'warn'
      ) + '<div class="card-foot"><button class="btn" data-go="people">العملاء والموردين</button></div>');
      return;
    }

    const itemByCode = {};
    for (const item of items) itemByCode[item.code] = item;

    // أسعار الموردين لكل صنف: بنجيبها مرة واحدة لكل صنف ونحتفظ بيها
    const priceCache = {};
    async function pricesFor(code) {
      if (!code) return null;
      if (priceCache[code]) return priceCache[code];
      try {
        priceCache[code] = await API.get('/analysis/item-prices', { item: code });
      } catch (error) {
        priceCache[code] = { suppliers: [] };
      }
      return priceCache[code];
    }

    // رصيد كل مورد (اللي ليه عليك)
    const balancesByCode = {};
    for (const row of balances.suppliers) balancesByCode[row.code] = row.balance;

    const supplierOptions = suppliers.map(supplier => ({
      value: supplier.code,
      label: supplier.code + ' — ' + supplier.name,
    }));

    const itemOptions = items.map(item => ({
      value: item.code,
      label: item.code + ' — ' + item.name,
    }));

    view.innerHTML =
      card('فاتورة شراء جديدة',
        '<form id="purchaseForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('التاريخ', '<input type="date" name="date" value="' + today() + '" required>') +
            '<div class="field"><label>المورد</label>' +
              '<select name="supplier" required>' +
              options(supplierOptions, '', 'اختار المورد') + '</select>' +
              '<span class="line-hint" id="supplierHint"></span>' +
            '</div>' +
            field('طريقة دفع المدفوع', '<select name="method">' +
              options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظات', '<input type="text" name="notes" placeholder="اختياري">') +
          '</div>' +

          '<div class="card-head" style="margin-top:16px">' +
            '<h2>البنود</h2>' +
            '<button type="button" class="btn small ghost" id="addLine">+ ضيف صنف</button>' +
          '</div>' +
          '<div class="lines" id="lines"></div>' +

          '<div class="form-grid" style="margin-top:14px">' +
            field('نقل', '<input type="number" step="0.01" min="0" name="shipping" value="0">') +
            field('تغليف', '<input type="number" step="0.01" min="0" name="packaging" value="0">') +
            field('مصاريف تانية', '<input type="number" step="0.01" min="0" name="other_costs" value="0">') +
            field('المدفوع للمورد دلوقتي', '<input type="number" step="0.01" min="0" name="paid_amount" value="0">') +
          '</div>' +

          '<div class="rows narrow" style="margin-top:14px">' +
            line('إجمالي البضاعة', '<span id="goodsTotal">0.00</span>') +
            line('مصاريف الفاتورة (نقل + تغليف + تانية)', '<span id="extrasTotal">0.00</span>') +
            line('نصيب الكيلو من المصاريف', '<span id="extraPerKg">0.00</span>') +
            line('إجمالي الفاتورة', '<span id="grandTotal">0.00</span>', 'total') +
            line('الباقي للمورد', '<span id="dueTotal">0.00</span>') +
          '</div>' +

          '<div id="warnings" style="margin-top:10px;display:grid;gap:6px"></div>' +
          '<div id="formError" style="margin-top:10px"></div>' +

          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">الباتشات بتتكوّن لوحدها من البنود</span>' +
            '<button type="submit" class="btn" id="saveButton">حفظ الفاتورة</button>' +
          '</div>' +
        '</form>'
      ) +
      '<div id="result"></div>';

    const form = view.querySelector('#purchaseForm');
    const linesBox = view.querySelector('#lines');
    const warnings = view.querySelector('#warnings');

    // ---------- بند جديد ----------
    function addLine() {
      const row = document.createElement('div');
      row.className = 'line-row buy';
      row.innerHTML =
        '<div class="field f-name">' +
          '<label>الصنف</label>' +
          '<select class="item-select">' + options(itemOptions, '', 'اختار الصنف') + '</select>' +
        '</div>' +
        '<div class="field f-qty">' +
          '<label>الكمية</label>' +
          '<div style="display:flex; gap:6px">' +
            '<input type="number" class="qty-in" step="0.001" min="0">' +
            '<select class="unit-select" style="max-width:104px"></select>' +
          '</div>' +
        '</div>' +
        '<div class="field f-price">' +
          '<label class="price-label">سعر الكيلو</label>' +
          '<input type="number" class="price-in" step="0.01" min="0">' +
        '</div>' +
        '<div class="field f-sacks">' +
          '<label>عدد الشكاير</label>' +
          '<input type="number" class="sacks-in" step="1" min="0" placeholder="اختياري">' +
        '</div>' +
        '<div class="field f-expiry">' +
          '<label>الانتهاء</label>' +
          '<input type="date" class="expiry-in">' +
        '</div>' +
        '<div class="field f-sum">' +
          '<label>الإجمالي</label>' +
          '<div class="line-sum num">0.00</div>' +
          '<span class="line-hint"></span>' +
        '</div>' +
        '<div class="field f-compare">' +
          '<div class="price-compare" hidden></div>' +
        '</div>' +
        '<button type="button" class="icon-btn f-del" title="امسح البند">×</button>';

      linesBox.appendChild(row);

      row.querySelector('.f-del').addEventListener('click', () => {
        if (linesBox.children.length > 1) {
          row.remove();
        } else {
          row.querySelector('.item-select').value = '';
          row.querySelector('.qty-in').value = '';
          row.querySelector('.price-in').value = '';
        }
        recalc();
      });

      // الوحدات بتاعة الصنف: وحدة المخزن والوحدة الكبيرة
      const itemSelect = row.querySelector('.item-select');
      const unitSelect = row.querySelector('.unit-select');
      // اسم خانة السعر بيتغيّر مع الوحدة المختارة (كيلو / شيكارة)
      const updatePriceLabel = () => {
        const item = itemByCode[itemSelect.value];
        const label = row.querySelector('.price-label');
        if (!label) return;
        const isPack = item && item.pack_unit && unitSelect.value === item.pack_unit;
        label.textContent = isPack ? 'سعر ' + item.pack_unit : 'سعر ' + ((item && item.unit) || 'الكيلو');
      };

      const syncUnits = () => {
        fillUnitSelect(unitSelect, itemByCode[itemSelect.value]);
        updatePriceLabel();
      };
      syncUnits();
      itemSelect.addEventListener('change', () => {
        syncUnits();
        recalc();
        updateCompare(row);
      });
      unitSelect.addEventListener('change', () => {
        updatePriceLabel();
        recalc();
        updateCompare(row);
      });
      row.querySelectorAll('input').forEach(input => input.addEventListener('input', () => {
        recalc();
        updateCompare(row);
      }));
      recalc();
      updateCompare(row);
    }

    // ---------- مقارنة الأسعار قبل الشراء ----------
    // سطر صغير تحت البند: أرخص مورد سجّل سعر للصنف ده.
    // لو دوست عليه بيتفتح جدول بكل الموردين، ومعه زرار «اشتري من الأرخص».
    async function updateCompare(row) {
      const box = row.querySelector('.price-compare');
      if (!box) return;

      const code = row.querySelector('.item-select').value;
      const price = Number(row.querySelector('.price-in').value) || 0;

      if (!code) {
        box.hidden = true;
        box.innerHTML = '';
        box.dataset.open = '';
        return;
      }

      const data = await pricesFor(code);
      const list = (data && data.suppliers) || [];

      if (!list.length) {
        box.hidden = true;
        box.innerHTML = '';
        return;
      }

      const cheapest = list[0];
      const unit = (data && data.unit) || '';
      const overPercent = price > 0 && cheapest.last_price > 0
        ? (price - cheapest.last_price) / cheapest.last_price * 100
        : 0;
      const tooHigh = overPercent >= 5 - 0.0001;
      const isOpen = box.dataset.open === '1';

      const supplierRows = list.map((supplier, index) => [
        esc(supplier.name) + (index === 0 && list.length > 1 ? ' <span class="tag">الأرخص</span>' : ''),
        '<span class="' + (index === 0 ? 'pc-best' : '') + '">' + num(supplier.last_price) + '</span>',
        supplier.last_date ? '<span class="num">' + esc(supplier.last_date) + '</span>' : '<span class="muted">—</span>',
        num(supplier.avg_price),
      ]);

      box.hidden = false;
      box.classList.toggle('open', isOpen);
      box.innerHTML =
        '<div class="pc-head">' +
          '<span class="pc-title">' + (list.length > 1
            ? list.length + ' موردين سجّلوا سعر للصنف'
            : 'مورد واحد سجّل سعر') + '</span>' +
          '<span class="pc-best">أرخص: ' + esc(cheapest.name) + ' — ' + money(cheapest.last_price) +
            (unit ? ' / ' + esc(unit) : '') + '</span>' +
          '<span class="pc-caret">' + (isOpen ? '▲' : '▼') + '</span>' +
        '</div>' +
        (tooHigh
          ? '<div class="pc-warn" style="margin-top:5px">' +
              'السعر اللي بيكتبه أعلى من أرخص مورد بـ ' + money(overPercent) + '% — ' +
              'أرخص سعر مسجل ' + money(cheapest.last_price) + ' عند ' + esc(cheapest.name) +
            '</div>'
          : '') +
        '<div class="pc-body">' +
          table(['المورد', 'آخر سعر', 'تاريخ آخر شراء', 'متوسط السعر'], supplierRows, {
            hideOnPhone: [3],
          }) +
          (form.supplier.value === cheapest.code
            ? '<div class="muted" style="font-size:11.5px;margin-top:6px">المورد المختار في الفاتورة هو الأرخص بالفعل.</div>'
            : '<div class="card-foot" style="margin-top:8px">' +
                '<button type="button" class="btn small pc-buy">اشتري من الأرخص (' + esc(cheapest.name) + ')</button>' +
              '</div>') +
        '</div>';

      const head = box.querySelector('.pc-head');
      if (head) {
        head.addEventListener('click', () => {
          box.dataset.open = box.dataset.open === '1' ? '' : '1';
          updateCompare(row);
        });
      }

      const buy = box.querySelector('.pc-buy');
      if (buy) {
        buy.addEventListener('click', event => {
          event.stopPropagation();
          const exists = suppliers.some(supplier => supplier.code === cheapest.code);
          if (!exists) {
            toast('المورد «' + cheapest.name + '» مش في القايمة', 'warn');
            return;
          }
          form.supplier.value = cheapest.code;
          recalc();
          updateCompare(row);
          toast('المورد اتغيّر لـ ' + cheapest.name + ' — أرخص سعر ' + money(cheapest.last_price));
        });
      }
    }

    // ---------- الحساب ----------
    function recalc() {
      const rows = Array.from(linesBox.children);
      let goods = 0;
      let totalQty = 0;

      const shipping = Number(form.shipping.value) || 0;
      const packaging = Number(form.packaging.value) || 0;
      const other = Number(form.other_costs.value) || 0;
      const extras = shipping + packaging + other;

      rows.forEach(row => {
        const quantity = Number(row.querySelector('.qty-in').value) || 0;
        const price = Number(row.querySelector('.price-in').value) || 0;
        const code = row.querySelector('.item-select').value;
        const factor = lineFactor(itemByCode[code], row.querySelector('.unit-select').value);
        goods += quantity * price;
        totalQty += quantity * factor;   // الكيلوات اللي داخلة المخزن
      });

      // نصيب الكيلو من مصاريف الفاتورة
      const extraPerKg = totalQty > 0 ? extras / totalQty : 0;

      // بنكتب تحت كل بند تكلفته النهائية بعد نصيبه من المصاريف
      rows.forEach(row => {
        const code = row.querySelector('.item-select').value;
        const price = Number(row.querySelector('.price-in').value) || 0;
        const quantity = Number(row.querySelector('.qty-in').value) || 0;
        const hint = row.querySelector('.f-sum .line-hint');

        row.querySelector('.line-sum').textContent = money(quantity * price);

        if (code) {
          const item = itemByCode[code] || {};
          const unit = item.unit || '';
          const chosenUnit = row.querySelector('.unit-select').value;
          const factor = lineFactor(item, chosenUnit);
          const basePrice = factor ? price / factor : price;
          const isPack = factor > 1;

          if (price <= 0) {
            hint.textContent = '';
          } else if (isPack) {
            // سعر الشيكارة بيتحوّل لكيلو، والتكلفة النهائية بتتحسب على الكيلو
            hint.textContent =
              money(quantity * factor) + ' ' + unit + ' · سعر ' + unit + ' ' + money(basePrice) +
              ' · التكلفة النهائية ' + money(basePrice + extraPerKg);
          } else {
            hint.textContent = 'التكلفة النهائية للـ' + unit + ': ' + money(basePrice + extraPerKg);
          }
        } else {
          hint.textContent = '';
        }
      });

      const total = goods + extras;
      const paid = Number(form.paid_amount.value) || 0;

      form.querySelector('#goodsTotal').textContent = money(goods);
      form.querySelector('#extrasTotal').textContent = money(extras);
      form.querySelector('#extraPerKg').textContent = money(extraPerKg);
      form.querySelector('#grandTotal').textContent = money(total);
      form.querySelector('#dueTotal').textContent = money(Math.max(total - paid, 0));

      // اللي ليه عند المورد
      const supplierHint = view.querySelector('#supplierHint');
      const supplierCode = form.supplier.value;
      const supplierRow = balancesByCode[supplierCode] || 0;
      supplierHint.textContent = supplierCode && supplierRow
        ? 'ليه ' + money(supplierRow) + ' ' + CURRENCY
        : '';

      const notes = [];
      if (paid > total + 0.009) {
        notes.push(notice('المدفوع أكبر من إجمالي الفاتورة.', 'bad'));
      }
      if (totalQty <= 0 && extras > 0) {
        notes.push(notice('اكتب الكميات عشان المصاريف تتوزع على الكيلو.', 'warn'));
      }
      warnings.innerHTML = notes.join('');
    }

    view.querySelector('#addLine').addEventListener('click', () => addLine());

    form.supplier.addEventListener('change', recalc);

    ['shipping', 'packaging', 'other_costs', 'paid_amount'].forEach(name => {
      form.querySelector('[name="' + name + '"]').addEventListener('input', recalc);
    });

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
          sacks: Number(row.querySelector('.sacks-in').value) || null,
          expiry: row.querySelector('.expiry-in').value || null,
        }))
        .filter(line => line.item && line.qty > 0 && line.unit_price > 0);

      if (!form.supplier.value) {
        errorBox.innerHTML = notice('اختار المورد الأول.', 'bad');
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
        const saved = await API.post('/purchases', {
          date: form.date.value,
          supplier: form.supplier.value,
          method: form.querySelector('[name="method"]').value,
          shipping: Number(form.shipping.value) || 0,
          packaging: Number(form.packaging.value) || 0,
          other_costs: Number(form.other_costs.value) || 0,
          paid_amount: Number(form.paid_amount.value) || 0,
          notes: form.notes.value,
          lines,
        });

        showPurchaseResult(view, saved);
        toast('اتحفظت الفاتورة ' + saved.number + ' ودخلت المخزن');

        form.reset();
        form.date.value = today();
        // الأسعار اتغيّرت بعد الفاتورة دي، فبنمسح الكاش عشان المقارنة تبقى محدّثة
        for (const key in priceCache) delete priceCache[key];
        linesBox.innerHTML = '';
        addLine();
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

    // فاتورة جاهزة جاية من «قرّر شراءك»
    try {
      const raw = window.localStorage.getItem('cremiza_prefill_purchase');
      if (raw) {
        window.localStorage.removeItem('cremiza_prefill_purchase');
        const prefill = JSON.parse(raw);
        if (prefill && Array.isArray(prefill.lines) && prefill.lines.length) {
          if (prefill.supplier) form.supplier.value = prefill.supplier;
          linesBox.innerHTML = '';
          for (const line of prefill.lines) {
            addLine();
            const row = linesBox.lastElementChild;
            const itemSelect = row.querySelector('.item-select');
            itemSelect.value = line.item;
            itemSelect.dispatchEvent(new Event('change'));
            const unitSelect = row.querySelector('.unit-select');
            if (line.unit) unitSelect.value = line.unit;
            row.querySelector('.qty-in').value = line.qty;
            row.querySelector('.price-in').value = line.unit_price;
          }
          recalc();
          toast('الفاتورة جاهزة من «قرّر شراءك» — راجعها واحفظها');
        }
      }
    } catch (error) {}
  },
};

// كارت النتيجة: بيعرض تكلفة الكيلو النهائية ورقم الباتش لكل بند
function showPurchaseResult(view, purchase) {
  const rows = purchase.lines.map(row => [
    '<span class="tag grey">' + esc(row.item_code) + '</span>',
    esc(row.item_name) + '<span class="line-hint num">' + esc(row.batch_no) + '</span>',
    num(row.qty, 'qty'),
    num(row.unit_price),
    '<strong>' + num(row.unit_cost) + '</strong>',
  ]);

  const html = card(
    'اتحفظت — ' + purchase.number,
    table(['الكود', 'الصنف', 'الكمية', 'سعر الكيلو', 'التكلفة النهائية'], rows) +
    '<div class="rows narrow" style="margin-top:10px">' +
      line('إجمالي الفاتورة', num(purchase.total)) +
      line('المدفوع', num(purchase.paid_amount)) +
      line('الباقي للمورد', num(purchase.remaining), 'total') +
    '</div>' +
    '<div class="card-foot">' +
      '<button class="btn small" data-print="purchase/' + purchase.id + '">اطبع الفاتورة</button>' +
      '<button class="btn small ghost" data-go="invoices">كل الفواتير</button>' +
      '<button class="btn small ghost" data-go="purchase">فاتورة تانية</button>' +
    '</div>',
    purchase.supplier_code + ' — ' + purchase.date
  );

  const box = view.querySelector('#result');
  box.innerHTML = html;
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

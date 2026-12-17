/*
  quotes.js — «عروض الموردين»: تسجيل سعر مورد من غير فاتورة شراء.

  الفكرة: المورد بيقولك سعره على التليفون أو الواتساب. بتسجله هنا بالتاريخ
  والوحدة (كيلو أو شيكارة) والشحن لو معروف، والعرض بيدخل المقارنة في
  «قرّر شراءك» زي أسعار الفواتير بالظبط.

  بس العرض مش شراء: مفيش مخزون، ولا مستحق مورد، ولا حركة خزنة، ولا فاتورة
  مسجلة — بيتسجل كسعر معلوم بس.

  لو نفس المورد والصنف اتسجلوا أكتر من مرة، الأحدث هو اللي داخل المقارنة،
  والقديم بيفضل في السجل.

  الفورم نفسه مستخدم في مكانين: الشاشة دي و«قرّر شراءك» — عشان يبقى
  التسجيل من أي حتة بنفس الحقول ونفس الحساب.
*/

window.Screens = window.Screens || {};

window.QuoteForm = {
  state: { item: '', supplier: '', date: '' },

  // اللي جاي من شاشة الأصناف أو من «قرّر شراءك»
  readPrefill() {
    let prefill = null;
    try {
      const raw = window.localStorage.getItem('cremiza_prefill_quote');
      if (raw) {
        prefill = JSON.parse(raw);
        window.localStorage.removeItem('cremiza_prefill_quote');
      }
    } catch (error) {
      prefill = null;
    }
    if (prefill) {
      if (prefill.item) this.state.item = prefill.item;
      if (prefill.supplier) this.state.supplier = prefill.supplier;
    }
    return prefill;
  },

  html(items, suppliers, opts) {
    const config = opts || {};
    const state = this.state;

    if (!items.length) {
      return notice('ضيف الأصناف الأول من شاشة «الأصناف»، وبعدها تقدر تسجل عروض الموردين.', 'warn');
    }

    const itemByCode = {};
    for (const item of items) itemByCode[item.code] = item;

    const chosenCode = state.item || (items[0] && items[0].code) || '';
    const chosenItem = itemByCode[chosenCode];

    const supplierOptions = suppliers.map(row => ({ value: row.code, label: row.code + ' — ' + row.name }));
    const itemOptions = items.map(row => ({ value: row.code, label: row.code + ' — ' + row.name }));

    return '<form id="' + esc(config.formId || 'quoteForm') + '" autocomplete="off">' +
      '<div class="form-grid">' +
        field('المورد', '<select name="supplier">' +
          options(supplierOptions, state.supplier, suppliers.length ? '' : 'مفيش موردين لسه') +
          '</select>') +
        field('الصنف', '<select name="item">' + options(itemOptions, chosenCode, '') + '</select>') +
        field('الوحدة', '<select name="unit">' +
          itemUnits(chosenItem).map(name => '<option value="' + esc(name) + '">' + esc(name) +
            '</option>').join('') +
          '</select>') +
        field('السعر', '<input type="number" step="0.01" min="0" name="price" required ' +
          'placeholder="سعر الوحدة المختارة">') +
        field('الشحن (اختياري)', '<input type="number" step="0.01" min="0" name="shipping" ' +
          'placeholder="سيبه فاضي لو مش معروف">') +
        field('تاريخ العرض', '<input type="date" name="date" value="' + esc(state.date || today()) + '">') +
        field('ملاحظة', '<input type="text" name="notes" placeholder="مثال: عرض ساري أسبوع">') +
        field('', '<button type="submit" class="btn block">' +
          esc(config.button || 'سجل العرض') + '</button>') +
      '</div>';
  },

  // بيرجع itemByCode عشان الشاشة تحتاجه، وبيربط التغيير والحفظ
  bind(form, items, onSaved) {
    if (!form) return null;
    const state = this.state;
    const itemByCode = {};
    for (const item of items) itemByCode[item.code] = item;

    const itemSelect = form.querySelector('[name="item"]');
    const unitSelect = form.querySelector('[name="unit"]');
    const supplierSelect = form.querySelector('[name="supplier"]');
    const dateInput = form.querySelector('[name="date"]');
    const button = form.querySelector('button[type="submit"]');

    itemSelect.addEventListener('change', () => {
      state.item = itemSelect.value;
      fillUnitSelect(unitSelect, itemByCode[itemSelect.value]);
    });
    if (supplierSelect) {
      supplierSelect.addEventListener('change', () => { state.supplier = supplierSelect.value; });
    }
    if (dateInput) {
      dateInput.addEventListener('change', () => { state.date = dateInput.value; });
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const label = button.textContent;
      button.disabled = true;
      button.textContent = 'بيسجل…';

      try {
        const saved = await API.post('/supplier-quotes', {
          supplier: inputValue(form, 'supplier'),
          item: inputValue(form, 'item'),
          unit: inputValue(form, 'unit'),
          price: inputNumber(form, 'price'),
          shipping: inputValue(form, 'shipping'),
          date: inputValue(form, 'date') || today(),
          notes: inputValue(form, 'notes'),
        });
        state.item = saved.item_code;
        state.supplier = saved.supplier_code;
        toast('اتسجل عرض ' + saved.supplier_name + ' — ' + Number(saved.price_per_kg).toFixed(2) + ' / ' + saved.unit);
        if (onSaved) await onSaved(saved);
      } catch (error) {
        toast(error.message, 'bad');
        button.disabled = false;
        button.textContent = label;
      }
    });

    return itemByCode;
  },
};

// تنزيل ملف JSON من المتصفح
function downloadJson(name, data) {
  const text = JSON.stringify(data, null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

window.Screens.quotes = {
  title: 'عروض الموردين',

  async render(view) {
    let items = await API.get('/items');
    let suppliers = await API.get('/suppliers');
    let quotes = await API.get('/supplier-quotes');

    window.QuoteForm.readPrefill();

    // العرض ده داخل المقارنة ولا سجل؟ الأحدث لكل (صنف + مورد + حجم عبوة)
    function statusMap() {
      const best = {};
      const map = {};
      const sorted = quotes.slice().sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return b.id - a.id;
      });
      for (const quote of sorted) {
        const key = quote.item_code + '|' + quote.supplier_code + '|' + quote.pack_factor;
        if (!best[key]) {
          best[key] = quote.id;
          map[quote.id] = 'current';
        } else {
          map[quote.id] = 'history';
        }
      }
      return map;
    }

    function listHtml() {
      const status = statusMap();

      const rows = quotes.map(quote => {
        const isCurrent = status[quote.id] === 'current';
        return {
          cells: [
            '<span class="num">' + esc(quote.date) + '</span>' +
              (quote.stale ? ' <span class="tag warn">قديم</span>' : ''),
            esc(quote.supplier_name) + ' <span class="muted" style="font-size:11px">' +
              esc(quote.supplier_code) + '</span>',
            esc(quote.item_name),
            num(quote.price_per_kg) + ' / ' + esc(quote.unit || ''),
            qty(quote.pack_factor) + ' ' + esc(quote.unit || '') + ' × ' + num(quote.pack_price),
            quote.shipping_known ? num(quote.shipping) : '<span class="muted">غير معروف</span>',
            isCurrent
              ? '<span class="tag ok">داخل المقارنة</span>'
              : '<span class="tag grey">سجل</span>',
            '<button class="btn small ghost" data-del="' + quote.id + '">حذف</button>',
          ],
        };
      });

      const staleCount = quotes.filter(quote => quote.stale).length;

      const withQuotes = suppliers.filter(row => quotes.some(quote => quote.supplier_code === row.code));

      const exportCard = card('ملف كل مورد (JSON)',
          (withQuotes.length
            ? '<div class="form-grid">' +
                field('المورد', '<select name="exportSupplier">' +
                  withQuotes.map(row => {
                    const count = quotes.filter(quote => quote.supplier_code === row.code).length;
                    return '<option value="' + esc(row.code) + '">' + esc(row.code) + ' — ' +
                      esc(row.name) + ' (' + count + ' عرض)</option>';
                  }).join('') +
                '</select>') +
              '</div>'
            : notice('لسه مفيش عروض مسجلة تنزلها.', 'warn')) +
          '<p class="muted" style="font-size:12.5px;margin-top:8px">' +
            'الملف بيطلع بصيغة JSON: المورد، وكل عرض بسعره وتاريخه وحالته (قديم ولا لسه). ' +
            'ينفع تراجعه على الكمبيوتر أو تبعته للمورد نفسه.</p>' +
          '<div class="card-foot" style="flex-wrap:wrap;gap:8px">' +
            (withQuotes.length
              ? '<button class="btn" type="button" id="dlSupplier">نزّل ملف المورد</button>' +
                '<button class="btn ghost" type="button" id="dlEach">ملف لكل مورد لوحده</button>' +
                '<button class="btn ghost" type="button" id="dlAll">ملف واحد بكل الموردين</button>'
              : '') +
            '<button class="btn ghost" type="button" data-go="files">ارفع ملف عروض</button>' +
          '</div>',
          withQuotes.length ? withQuotes.length + ' مورد عنده عروض' : ''
        );

      const listCard = card('العروض المسجلة',
        table(['التاريخ', 'المورد', 'الصنف', 'سعر الكيلو', 'العبوة', 'الشحن', 'الحالة', ''], rows, {
          hideOnPhone: [4, 5],
          empty: 'لسه مفيش عروض مسجلة — سجل أول عرض من الفورم فوق',
        }) +
        notice('الأحدث لكل مورد وصنف هو اللي داخل المقارنة، والقديم بيفضل هنا في السجل. ' +
          'والعرض اللي عدى 30 يوم بيتعلم «قديم» — لسه بيدخل المقارنة، بس راجعه قبل ما تشتري عليه.' +
          (staleCount ? ' عندك ' + staleCount + ' عرض قديم.' : ''), staleCount ? 'warn' : '') +
        '<div class="card-foot"><button class="btn" data-go="decide">روح «قرّر شراءك»</button></div>',
        quotes.length + ' عرض مسجل'
      );

      return listCard + exportCard;
    }

    function paint() {
      view.innerHTML =
        card('سجل عرض سعر مورد',
          window.QuoteForm.html(items, suppliers, {}) +
          '<p class="muted" style="font-size:12.5px;margin-top:10px">' +
            'العرض ده سعر معلوم بس — مش بيضيف مخزون ولا بيعمل مستحق للمورد ولا بيحرك الخزنة.</p>',
          'سعّر بالوحدة اللي المورد بيبيع بيها') +
        listHtml();

      const form = view.querySelector('#quoteForm');
      window.QuoteForm.bind(form, items, async () => {
        quotes = await API.get('/supplier-quotes');
        paint();
      });

      const dlOne = view.querySelector('#dlSupplier');
      if (dlOne) {
        dlOne.addEventListener('click', async () => {
          const code = inputValue(view, 'exportSupplier');
          if (!code) return;
          dlOne.disabled = true;
          try {
            const data = await API.get('/export/supplier-quotes', { supplier: code });
            downloadJson('cremiza-quotes-' + code + '-' + today() + '.json', data);
            toast('اتنزّل ملف ' + code + ' — ' + data.count + ' عرض');
          } catch (error) {
            toast('مش قادر أنزّل الملف: ' + error.message, 'bad');
          }
          dlOne.disabled = false;
        });
      }

      const dlEach = view.querySelector('#dlEach');
      if (dlEach) {
        dlEach.addEventListener('click', async () => {
          const codes = [...view.querySelectorAll('[name="exportSupplier"] option')].map(o => o.value);
          dlEach.disabled = true;
          let done = 0;
          for (const code of codes) {
            try {
              const data = await API.get('/export/supplier-quotes', { supplier: code });
              downloadJson('cremiza-quotes-' + code + '-' + today() + '.json', data);
              done += 1;
            } catch (error) {
              toast('مش قادر أنزّل ملف ' + code + ': ' + error.message, 'bad');
            }
            await new Promise(r => setTimeout(r, 400));
          }
          dlEach.disabled = false;
          toast('اتنزّل ' + done + ' ملف — ملف لكل مورد');
        });
      }

      const dlAll = view.querySelector('#dlAll');
      if (dlAll) {
        dlAll.addEventListener('click', async () => {
          dlAll.disabled = true;
          try {
            const data = await API.get('/export/supplier-quotes-all');
            downloadJson('cremiza-suppliers-quotes-' + today() + '.json', data);
            toast('اتنزّل ملف فيه ' + data.suppliers_count + ' مورد');
          } catch (error) {
            toast('مش قادر أنزّل الملف: ' + error.message, 'bad');
          }
          dlAll.disabled = false;
        });
      }

      view.querySelectorAll('[data-del]').forEach(button => {
        button.addEventListener('click', async () => {
          if (!window.confirm('تحذف العرض ده؟')) return;
          button.disabled = true;
          try {
            await API.post('/supplier-quotes/delete', { id: Number(button.dataset.del) });
            quotes = await API.get('/supplier-quotes');
            toast('اتحذف العرض');
            paint();
          } catch (error) {
            toast(error.message, 'bad');
            button.disabled = false;
          }
        });
      });
    }

    paint();
  },
};

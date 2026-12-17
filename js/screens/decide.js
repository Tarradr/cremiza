/*
  decide.js — «قرّر شراءك»: مقارنة عروض الموردين قبل الشراء.

  الفكرة: المقارنة بالتكلفة النهائية للكمية اللي محتاجها، مش بأرخص سعر كيلو.
      التكلفة = (عدد العبوات × سعر العبوة) + الشحن
  وعدد العبوات = أكبر من (الكمية المطلوبة ÷ حجم العبوة) وأقل عدد عبوات للمورد.

  الشحن اللي مش مسجل على الفاتورة بيتعلّم «شحن غير معروف» وبيتشال من الترتيب،
  ويقدر المستخدم يكتبه بإيده فيدخل المقارنة.

  الأسعار بتيجي من حاجتين: فواتير الشراء، وعروض الموردين المسجلة من غير فاتورة
  (شاشة «عروض الموردين» أو من هنا). الاتنين بيتقارنوا بنفس الطريقة، بس كل سطر
  بيتعلّم مصدره: «شراء» ولا «عرض سعر». الأحدث لكل (صنف + مورد + حجم عبوة)
  هو اللي داخل الترتيب، والأقدم بيروح للسجل تحت.

  الصفحة بتجهّز مسودة فاتورة شراء بس — مفيش أي حفظ ولا مخزون ولا خزنة
  غير لما يفتح الفاتورة ويحفظها بنفسه.
*/

window.Screens = window.Screens || {};

window.Screens.decide = {
  title: 'قرّر شراءك',

  async render(view) {
    const [offersData, items, suppliers] = await Promise.all([
      API.get('/analysis/offers'),
      API.get('/items'),
      API.get('/suppliers'),
    ]);

    const offers = (offersData.offers || []).slice();
    const history = (offersData.history || []).slice();
    const staleDays = offersData.stale_days || 30;
    window.QuoteForm.readPrefill();
    const itemByCode = {};
    for (const item of items) itemByCode[item.code] = item;

    const chosen = window.Screens.decide.chosen || (window.Screens.decide.chosen = {});
    const shippingEdits = window.Screens.decide.shipping || (window.Screens.decide.shipping = {});
    const minPacks = window.Screens.decide.minPacks || (window.Screens.decide.minPacks = {});
    const state = { search: '' };

    if (!offers.length) {
      view.innerHTML =
        card('قرّر شراءك',
          notice('لسه مفيش أسعار موردين. سجّل عرض سعر مورد من هنا على طول — من غير ' +
            'فاتورة شراء — والمقارنة هتشتغل. كمان أي فاتورة شراء بتحفظها بتدخل المقارنة لوحدها.', 'warn')) +
        card('سجل عرض سعر مورد',
          window.QuoteForm.html(items, suppliers, { formId: 'decideQuote', button: 'سجل العرض' }) +
          '<p class="muted" style="font-size:12.5px;margin-top:10px">' +
            'العرض ده سعر معلوم بس — مش بيضيف مخزون ولا بيعمل مستحق للمورد ولا بيحرك الخزنة.</p>',
          'من غير فاتورة شراء') +
        '<div class="card-foot"><button class="btn ghost" data-go="quotes">كل العروض المسجلة</button></div>';

      window.QuoteForm.bind(view.querySelector('#decideQuote'), items, async () => {
        await window.Screens.decide.render(view);
      });
      return;
    }

    const itemCodes = [];
    const seen = {};
    for (const offer of offers) {
      if (seen[offer.item_code]) continue;
      seen[offer.item_code] = true;
      itemCodes.push(offer.item_code);
    }

    view.innerHTML =
      card('اختار اللي محتاج تشتريه',
        '<div class="form-grid">' +
          field('دور على صنف', '<input type="search" id="decideSearch" placeholder="اسم الصنف أو الكود">') +
        '</div>' +
        '<div id="decideList" style="margin-top:10px"></div>',
        'اكتب الكمية بالوحدة الأساسية (كجم/لتر)'
      ) +
      '<div id="decideOut"></div>';

    const listBox = view.querySelector('#decideList');
    const outBox = view.querySelector('#decideOut');

    function offerKey(offer) {
      return offer.item_code + '|' + offer.supplier_code + '|' + offer.pack_factor;
    }

    function shippingOf(offer) {
      const key = offerKey(offer);
      if (shippingEdits[key] !== undefined && shippingEdits[key] !== '') return Number(shippingEdits[key]);
      return offer.shipping;
    }

    function shippingKnown(offer) {
      const key = offerKey(offer);
      if (shippingEdits[key] !== undefined && shippingEdits[key] !== '') return true;
      return !!offer.shipping_known;
    }

    function minPacksOf(offer) {
      const key = offerKey(offer);
      if (minPacks[key] !== undefined && minPacks[key] !== '') return Math.max(1, Number(minPacks[key]));
      if (offer.packs && offer.packs > 0) return Math.max(1, Math.round(offer.packs));
      return 1;
    }

    // تكلفة العرض للكمية المطلوبة
    function costOf(offer, qty) {
      const packsNeeded = Math.max(minPacksOf(offer), Math.ceil(qty / (offer.pack_factor || 1) - 0.000001));
      const goods = packsNeeded * offer.pack_price;
      const shipping = shippingOf(offer);
      return {
        packs: packsNeeded,
        goods: goods,
        shipping: shipping,
        total: goods + shipping,
        kg: packsNeeded * (offer.pack_factor || 1),
      };
    }

    function pickRows() {
      const term = state.search.trim().toLowerCase();
      const list = itemCodes.filter(code => {
        if (!term) return true;
        const item = itemByCode[code] || {};
        return String(code).toLowerCase().indexOf(term) !== -1 ||
          String(item.name || '').toLowerCase().indexOf(term) !== -1;
      });

      if (!list.length) return notice('مفيش صنف بالاسم ده.', 'warn');

      return list.map(code => {
        const item = itemByCode[code] || {};
        const itemOffers = offers.filter(offer => offer.item_code === code);
        const cheapest = itemOffers.slice().sort((a, b) => a.price_per_kg - b.price_per_kg)[0];
        const isOn = !!chosen[code];

        return '<div class="pick-row' + (isOn ? ' on' : '') + '">' +
          '<label class="pick-name">' +
            '<input type="checkbox" data-pick="' + esc(code) + '"' + (isOn ? ' checked' : '') + '>' +
            '<span>' + esc(item.name || code) + '</span>' +
          '</label>' +
          '<span class="pick-price">' +
            itemOffers.length + ' عرض · أرخص كيلو: ' +
            (cheapest ? esc(cheapest.supplier_name) + ' ' + money(cheapest.price_per_kg) : '—') +
          '</span>' +
          '<input type="number" class="pick-qty" step="0.001" min="0" data-qty="' + esc(code) + '"' +
            ' placeholder="الكمية" value="' + (chosen[code] ? esc(chosen[code]) : '') + '">' +
        '</div>';
      }).join('');
    }

    // خلاصة مصدر السعر: شراء من فاتورة ولا عرض سعر متسجل
    function sourceCell(offer) {
      const age = offer.age_days;
      const ageText = age === null || age === undefined ? '' :
        ' <span class="muted" style="font-size:11px">(' + (age === 0 ? 'النهارده' : age + ' يوم') + ')</span>';
      const badge = offer.source === 'quote'
        ? '<span class="tag">عرض سعر</span>'
        : '<span class="tag grey">شراء</span>';
      const stale = offer.stale ? ' <span class="tag warn">قديم</span>' : '';
      return badge + ' <span class="num">' + esc(offer.date) + '</span>' + ageText + stale;
    }

    function offerCards() {
      const picked = itemCodes.filter(code => chosen[code] && Number(chosen[code]) > 0);
      if (!picked.length) {
        return card('المقارنة', notice('اختار صنف واكتب الكمية عشان تظهر عروض الموردين.', 'warn'));
      }

      let bestTotal = 0;
      let worstTotal = 0;
      const cards = [];

      for (const code of picked) {
        const needQty = Number(chosen[code]) || 0;
        const item = itemByCode[code] || {};
        const itemOffers = offers
          .filter(offer => offer.item_code === code)
          .map(offer => {
            const cost = costOf(offer, needQty);
            return Object.assign({}, offer, {
              cost: cost,
              known: shippingKnown(offer),
              perKgFinal: cost.kg ? cost.total / cost.kg : 0,
            });
          });

        const ranked = itemOffers.filter(row => row.known).sort((a, b) => a.cost.total - b.cost.total);
        const unknown = itemOffers.filter(row => !row.known);

        if (ranked.length) {
          bestTotal += ranked[0].cost.total;
          worstTotal += ranked[ranked.length - 1].cost.total;
        }

        const rows = ranked.map((offer, index) => [
          (index === 0 ? '<span class="tag">الأفضل</span> ' : '') + esc(offer.supplier_name),
          sourceCell(offer),
          num(offer.price_per_kg) + ' / ' + esc(offer.unit),
          qty(offer.pack_factor) + ' ' + esc(offer.unit) + ' × ' + num(offer.pack_price),
          offer.cost.packs + ' عبوات (' + qty(offer.cost.kg) + ' ' + esc(offer.unit) + ')',
          num(offer.cost.shipping),
          '<strong>' + num(offer.cost.total) + '</strong>',
        ]);

        const unknownRows = unknown.map(offer => [
          esc(offer.supplier_name),
          sourceCell(offer),
          num(offer.price_per_kg) + ' / ' + esc(offer.unit),
          offer.cost.packs + ' عبوات',
          '<input type="number" step="0.01" min="0" data-ship="' + esc(offerKey(offer)) + '" placeholder="اكتب الشحن">',
          '<span class="muted">شحن غير معروف</span>',
        ]);

        cards.push(card('مقارنة: ' + (item.name || code),
          '<div class="rows">' +
            line('الكمية المطلوبة', qty(needQty) + ' ' + esc(item.unit || '')) +
            (ranked.length
              ? line('أفضل عرض', esc(ranked[0].supplier_name) + ' — ' + num(ranked[0].cost.total))
              : '') +
            (ranked.length > 1
              ? line('فرق الأفضل عن الأغلى', num(ranked[ranked.length - 1].cost.total - ranked[0].cost.total))
              : '') +
          '</div>' +
          (rows.length
            ? '<div style="margin-top:10px">' + table(
                ['المورد', 'السعر من', 'سعر الكيلو', 'العبوة', 'الكمية المطلوبة', 'شحن', 'التكلفة النهائية'],
                rows, { hideOnPhone: [1, 5] }) + '</div>'
            : notice('مفيش عرض بشحن معروف للصنف ده — اكتب الشحن تحت عشان يدخل المقارنة.', 'warn')) +
          (unknownRows.length
            ? '<div style="margin-top:12px">' +
                notice('عروض شحنها غير معروف — مش داخلة الترتيب لحد ما تكتب الشحن:', 'warn') +
                table(['المورد', 'السعر من', 'سعر الكيلو', 'العبوات', 'الشحن', ''], unknownRows, { hideOnPhone: [1, 3] }) +
              '</div>'
            : ''),
          'التكلفة = عدد العبوات × سعر العبوة + الشحن'
        ));
      }

      const saving = worstTotal - bestTotal;

      const totals = card('الملخص',
        '<div class="rows">' +
          line('لو مشيت بأفضل عرض لكل صنف', num(bestTotal)) +
          line('لو مشيت بأغلى عرض لكل صنف', num(worstTotal)) +
          line('التوفير', num(saving), 'total') +
        '</div>' +
        notice('التكلفة دي للبضاعة + الشحن المسجل. لو هتشتري من أكتر من مورد، كل مورد بيتحسب ' +
          'له شحن لوحده — يعني ممكن تزيد عن الرقم ده.', '')
      );

      return cards.join('') + totals;
    }

    // مسودات الفواتير: مسودة لكل مورد
    function drafts() {
      const picked = itemCodes.filter(code => chosen[code] && Number(chosen[code]) > 0);
      if (!picked.length) return '';

      const bySupplier = {};
      for (const code of picked) {
        const needQty = Number(chosen[code]) || 0;
        const item = itemByCode[code] || {};
        const candidates = offers
          .filter(offer => offer.item_code === code)
          .map(offer => {
            const cost = costOf(offer, needQty);
            return Object.assign({}, offer, { cost: cost, known: shippingKnown(offer) });
          })
          .filter(offer => offer.known)
          .sort((a, b) => a.cost.total - b.cost.total);

        if (!candidates.length) continue;
        const best = candidates[0];
        const entry = bySupplier[best.supplier_code] || (bySupplier[best.supplier_code] = {
          code: best.supplier_code, name: best.supplier_name, lines: [], total: 0,
        });
        entry.lines.push({
          item: code,
          qty: needQty,
          unit_price: best.price_per_kg,
          unit: item.unit || 'كجم',
        });
        entry.total += best.cost.total;
      }

      const list = Object.keys(bySupplier).map(key => bySupplier[key]).sort((a, b) => a.total - b.total);

      if (!list.length) {
        return card('مسودات الفواتير', notice('مفيش عرض بشحن معروف — اكتب الشحن الأول.', 'warn'));
      }

      const rows = list.map(row => [
        esc(row.name),
        String(row.lines.length) + ' صنف',
        '<strong>' + num(row.total) + '</strong>',
        '<button class="btn small" type="button" data-draft="' + esc(row.code) + '">افتح مسودة</button>',
      ]);

      return card('مسودات الفواتير',
        table(['المورد', 'أصناف', 'التكلفة التقديرية', ''], rows, { hideOnPhone: [1] }) +
        notice(list.length > 1
          ? 'الأصناف اتوزّعت على ' + list.length + ' موردين — كل مسودة فاتورة لوحدها، ' +
            'وكل مورد له شحن، فالتكلفة الحقيقية ممكن تزيد.'
          : 'كل الأصناف من مورد واحد — مسودة فاتورة واحدة.', list.length > 1 ? 'warn' : '') +
        '<p class="muted" style="font-size:12.5px;margin-top:8px">' +
          'المسودة مجرد فاتورة مفتوحة بالبنود والأسعار — مفيش مخزون ولا مستحق مورد ولا خزنة ' +
          'بتتسجل غير لما تراجعها وتدوس «حفظ الفاتورة».</p>',
        'مسودة — مش شراء مسجل'
      );
    }

    // سجل عرض سعر مورد من غير فاتورة شراء
    function quoteCard() {
      return card('سجل عرض سعر مورد',
        window.QuoteForm.html(items, suppliers, { formId: 'decideQuote', button: 'سجل العرض' }) +
        '<p class="muted" style="font-size:12.5px;margin-top:10px">' +
          'العرض ده سعر معلوم بس — مش بيضيف مخزون ولا بيعمل مستحق للمورد ولا بيحرك الخزنة، ' +
          'وبيدخل المقارنة زي أسعار الفواتير.</p>',
        'من غير فاتورة شراء'
      );
    }

    // الأسعار الأقدم: الأحدث بس هو اللي في المقارنة، ودي بتبقى للسجل
    function historyCard() {
      if (!history.length) return '';

      const rows = history.slice(0, 25).map(offer => ({
        cells: [
          '<span class="num">' + esc(offer.date) + '</span>' +
            (offer.stale ? ' <span class="tag warn">قديم</span>' : ''),
          esc(offer.supplier_name),
          esc(offer.item_name),
          offer.source === 'quote'
            ? '<span class="tag">عرض سعر</span>'
            : '<span class="tag grey">شراء</span>',
          num(offer.price_per_kg) + ' / ' + esc(offer.unit),
          qty(offer.pack_factor) + ' ' + esc(offer.unit) + ' × ' + num(offer.pack_price),
          offer.shipping_known ? num(offer.shipping) : '<span class="muted">غير معروف</span>',
          offer.source === 'quote'
            ? '<button class="btn small ghost" data-delq="' + offer.quote_id + '">حذف</button>'
            : '',
        ],
      }));

      return card('سجل الأسعار الأقدم',
        table(['التاريخ', 'المورد', 'الصنف', 'المصدر', 'سعر الكيلو', 'العبوة', 'الشحن', ''],
          rows, { hideOnPhone: [5, 6] }) +
        notice('دي أسعار أقدم لنفس المورد والصنف — الأحدث هو اللي داخل المقارنة فوق. ' +
          'العرض الأقدم من ' + staleDays + ' يوم بيتعلم «قديم».', ''),
        history.length + ' سعر في السجل'
      );
    }

    function paintOut() {
      outBox.innerHTML = offerCards() + drafts() + quoteCard() + historyCard();
    }

    function paint() {
      listBox.innerHTML = pickRows();
      paintOut();
      bind();
    }

    function bind() {
      listBox.querySelectorAll('[data-pick]').forEach(box => {
        box.addEventListener('change', () => {
          const code = box.dataset.pick;
          if (box.checked) {
            chosen[code] = chosen[code] || '';
            const input = listBox.querySelector('[data-qty="' + code + '"]');
            if (input) input.focus();
          } else {
            delete chosen[code];
          }
          paint();
        });
      });

      listBox.querySelectorAll('[data-qty]').forEach(input => {
        input.addEventListener('input', () => {
          const code = input.dataset.qty;
          const value = input.value.trim();
          if (value) chosen[code] = value;
          else delete chosen[code];
          paintOut();
          bind();
        });
      });

      outBox.querySelectorAll('[data-ship]').forEach(input => {
        input.addEventListener('change', () => {
          const key = input.dataset.ship;
          const value = input.value.trim();
          if (value === '') delete shippingEdits[key];
          else shippingEdits[key] = Number(value);
          paintOut();
          bind();
        });
      });

      outBox.querySelectorAll('[data-draft]').forEach(button => {
        button.addEventListener('click', () => {
          const supplierCode = button.dataset.draft;
          const picked = itemCodes.filter(code => chosen[code] && Number(chosen[code]) > 0);

          const lines = [];
          for (const code of picked) {
            const needQty = Number(chosen[code]) || 0;
            const item = itemByCode[code] || {};
            const best = offers
              .filter(offer => offer.item_code === code && offer.supplier_code === supplierCode)
              .map(offer => Object.assign({}, offer, { cost: costOf(offer, needQty), known: shippingKnown(offer) }))
              .filter(offer => offer.known)
              .sort((a, b) => a.cost.total - b.cost.total)[0];
            if (!best) continue;
            lines.push({ item: code, qty: needQty, unit_price: best.price_per_kg, unit: item.unit || 'كجم' });
          }

          if (!lines.length) {
            toast('المورد ده مش عنده عروض بشحن معروف للأصناف المختارة', 'warn');
            return;
          }

          try {
            window.localStorage.setItem('cremiza_prefill_purchase', JSON.stringify({
              supplier: supplierCode,
              lines: lines,
            }));
          } catch (error) {}

          toast('مسودة فاتورة جاهزة — راجعها واحفظها');
          location.hash = '#/purchase';
        });
      });
      // فورم تسجيل عرض سعر من غير فاتورة
      window.QuoteForm.bind(outBox.querySelector('#decideQuote'), items, async () => {
        await window.Screens.decide.render(view);
      });

      // حذف عرض سعر من السجل
      outBox.querySelectorAll('[data-delq]').forEach(button => {
        button.addEventListener('click', async () => {
          if (!window.confirm('تحذف العرض ده؟')) return;
          button.disabled = true;
          try {
            await API.post('/supplier-quotes/delete', { id: Number(button.dataset.delq) });
            toast('اتحذف العرض');
            await window.Screens.decide.render(view);
          } catch (error) {
            toast(error.message, 'bad');
            button.disabled = false;
          }
        });
      });
    }

    const search = view.querySelector('#decideSearch');
    if (search) {
      search.addEventListener('input', () => {
        state.search = search.value || '';
        listBox.innerHTML = pickRows();
        bind();
      });
    }

    paint();
  },
};

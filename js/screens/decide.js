/*
  decide.js — «قرّر شراءك»: مقارنة الموردين قبل أي عملية شراء.

  بتختار الأصناف اللي محتاجها والكمية، فتشوف:
    أرخص مورد لكل صنف وسعره، وأغلى مورد، والفرق بالنسبة المئوية، وآخر شراء.
    وإجمالي التكلفة لو اشتريت كل صنف من أرخص مورد، وكام توفّر عن الأغلى.
    وتجميع حسب المورد: لو هتشتري كل حاجة من مورد واحد، التكلفة كام.

  وفي الآخر زرار «فاتورة» جنب كل مورد بيفتح فاتورة شراء جاهزة بالبنود والأسعار.
*/

window.Screens = window.Screens || {};

window.Screens.decide = {
  title: 'قرّر شراءك',

  async render(view) {
    const data = await API.get('/analysis/supplier-prices', { flag_percent: 5 });
    const items = data.items;

    if (!items.length) {
      view.innerHTML = card('قرّر شراءك', notice(
        'لسه مفيش مشتريات مسجلة، فمفيش أسعار موردين أقارن بيها. ' +
        'سجّل فاتورة شراء أو اتنين وبعدها الصفحة دي هتبقى مفيدة.', 'warn'
      ) + '<div class="card-foot"><button class="btn" data-go="purchase">فاتورة شراء</button></div>');
      return;
    }

    // الاختيار محفوظ على الشاشة نفسها عشان ميتلغي مع كل رسم
    const chosen = window.Screens.decide.chosen || (window.Screens.decide.chosen = {});
    const state = { search: '' };

    view.innerHTML =
      card('اختار اللي محتاج تشتريه',
        '<div class="form-grid">' +
          field('دور على صنف', '<input type="search" id="decideSearch" placeholder="اسم الصنف أو الكود">') +
        '</div>' +
        '<div id="decideList" style="margin-top:10px"></div>',
        'الكمية اختيارية — من غيرها بنقارن بالكيلو'
      ) +
      '<div id="decideOut"></div>';

    const listBox = view.querySelector('#decideList');
    const outBox = view.querySelector('#decideOut');

    function pickRows() {
      const term = state.search.trim().toLowerCase();
      const filtered = items.filter(row => !term ||
        String(row.name).toLowerCase().indexOf(term) !== -1 ||
        String(row.code).toLowerCase().indexOf(term) !== -1);

      if (!filtered.length) return notice('مفيش صنف بالاسم ده.', 'warn');

      return filtered.map(row => {
        const cheapest = row.cheapest;
        const isOn = !!chosen[row.code];
        return '<div class="pick-row' + (isOn ? ' on' : '') + '">' +
          '<label class="pick-name">' +
            '<input type="checkbox" data-pick="' + esc(row.code) + '"' + (isOn ? ' checked' : '') + '>' +
            '<span>' + esc(row.name) + '</span>' +
          '</label>' +
          '<span class="pick-price">' + (cheapest
            ? 'أرخص: ' + esc(cheapest.name) + ' — ' + money(cheapest.last_price) + ' / ' + esc(row.unit || '')
            : '<span class="muted">مفيش سعر</span>') + '</span>' +
          '<input type="number" class="pick-qty" step="0.001" min="0" data-qty="' + esc(row.code) + '"' +
            ' placeholder="الكمية" value="' + (chosen[row.code] ? esc(chosen[row.code]) : '') + '">' +
        '</div>';
      }).join('');
    }

    function money2(value) {
      return money(value);
    }

    function summary() {
      const picked = items.filter(row => chosen[row.code] && Number(chosen[row.code]) > 0);

      if (!picked.length) {
        return card('الملخص', notice('اختار صنف واكتب الكمية عشان يظهر الحساب.', 'warn'));
      }

      let cheapTotal = 0;
      let priceyTotal = 0;

      const detailRows = picked.map(row => {
        const qty = Number(chosen[row.code]) || 0;
        const cheapest = row.cheapest;
        const priciest = row.priciest;
        const cheapLine = cheapest ? qty * cheapest.last_price : 0;
        const priceyLine = priciest ? qty * priciest.last_price : cheapLine;
        cheapTotal += cheapLine;
        priceyTotal += priceyLine;

        const lastDate = (row.suppliers || []).reduce((latest, supplier) =>
          (supplier.last_date && supplier.last_date > latest ? supplier.last_date : latest), '');

        return [
          '<span class="tag grey">' + esc(row.code) + '</span>',
          esc(row.name),
          num(qty, 'qty'),
          cheapest ? esc(cheapest.name) + ' — ' + num(cheapest.last_price) : '<span class="muted">—</span>',
          priciest ? num(priciest.last_price) : '<span class="muted">—</span>',
          row.spread_percent ? num(row.spread_percent) + ' %' : '<span class="muted">—</span>',
          lastDate ? '<span class="num">' + esc(lastDate) + '</span>' : '<span class="muted">—</span>',
        ];
      });

      const saving = priceyTotal - cheapTotal;

      // تجميع حسب المورد: لو هتشتري كل حاجة من مورد واحد
      const perSupplier = {};
      for (const row of picked) {
        const qty = Number(chosen[row.code]) || 0;
        for (const supplier of row.suppliers || []) {
          const entry = perSupplier[supplier.code] || (perSupplier[supplier.code] = {
            code: supplier.code, name: supplier.name, total: 0, covered: 0, missing: 0,
          });
          entry.total += qty * supplier.last_price;
          entry.covered += 1;
        }
      }
      for (const code in perSupplier) {
        perSupplier[code].missing = picked.length - perSupplier[code].covered;
      }
      const supplierRows = Object.keys(perSupplier)
        .map(key => perSupplier[key])
        .sort((a, b) => a.total - b.total)
        .map(row => [
          esc(row.name),
          String(row.covered) + (row.missing ? ' <span class="muted">(ناقص ' + row.missing + ')</span>' : ''),
          '<strong>' + num(row.total) + '</strong>',
          '<button class="btn small ghost" type="button" data-invoice="' + esc(row.code) + '">فاتورة</button>',
        ]);

      return card('الملخص',
          table(['الكود', 'الصنف', 'الكمية', 'أرخص مورد', 'أغلى سعر', 'الفرق', 'آخر شراء'], detailRows, {
            hideOnPhone: [6],
          })
        ) +
        card('التكلفة',
          '<div class="rows">' +
            line('لو اشتريت من أرخص مورد لكل صنف', num(cheapTotal)) +
            line('لو اشتريت من أغلى مورد', num(priceyTotal)) +
            line('التوفير لو مشيت بالأرخص', num(saving), 'total') +
          '</div>'
        ) +
        card('تجميع حسب المورد',
          table(['المورد', 'أصناف', 'التكلفة'], supplierRows, {
            empty: 'مفيش موردين لأسعار الأصناف دي',
            hideOnPhone: [1],
          }),
          'زرار «فاتورة» بيفتح فاتورة شراء جاهزة من المورد ده'
        );
    }

    function paint() {
      listBox.innerHTML = pickRows();
      outBox.innerHTML = summary();
      bind();
    }

    function bind() {
      listBox.querySelectorAll('[data-pick]').forEach(box => {
        box.addEventListener('change', () => {
          const code = box.dataset.pick;
          if (box.checked) {
            chosen[code] = chosen[code] || '';
            const row = listBox.querySelector('[data-qty="' + code + '"]');
            if (row) row.focus();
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
          // بنحدّث الملخص بس، عشان الكتابة متقطعش
          outBox.innerHTML = summary();
          bind();
        });
      });

      outBox.querySelectorAll('[data-invoice]').forEach(button => {
        button.addEventListener('click', () => {
          const supplierCode = button.dataset.invoice;
          const picked = items.filter(row => chosen[row.code] && Number(chosen[row.code]) > 0);

          const lines = [];
          for (const row of picked) {
            const supplier = (row.suppliers || []).find(entry => entry.code === supplierCode);
            if (!supplier) continue;
            lines.push({
              item: row.code,
              qty: Number(chosen[row.code]) || 0,
              unit_price: supplier.last_price,
              unit: row.unit || 'كجم',
            });
          }

          if (!lines.length) {
            toast('المورد ده مش مسجّل عليه سعر للأصناف اللي اخترتها', 'warn');
            return;
          }

          try {
            window.localStorage.setItem('cremiza_prefill_purchase', JSON.stringify({
              supplier: supplierCode,
              lines: lines,
            }));
          } catch (error) {}

          toast('فاتورة جاهزة — راجعها واحفظها');
          location.hash = '#/purchase';
          if (location.hash === '#/purchase') {
            setTimeout(() => { location.hash = '#/dashboard'; location.hash = '#/purchase'; }, 50);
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

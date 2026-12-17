/*
  files.js (الشاشة) — «الملفات والاستيراد».

  تلات تبويبات:
    استيراد: أصناف من JSON، وفواتير (بيع/شراء) وتحصيلات من JSON — بمعاينة قبل التنفيذ.
    مرفقات: صورة أو PDF على أي فاتورة شراء أو مصروف أو تحصيل، بتتخزن على الجهاز.
    تصدير: كل البيانات والتقارير كملفات JSON، ونسخة المرفقات.

  كله محلي: مفيش أي رفع على أي سيرفر.
*/

window.Screens = window.Screens || {};

window.Screens.files = {
  title: 'الملفات والاستيراد',

  async render(view) {
    const state = { tab: window.Screens.files.lastTab || 'import' };

    view.innerHTML =
      '<div class="tabs" id="filesTabs">' +
        '<button data-tab="import">استيراد</button>' +
        '<button data-tab="attach">مرفقات</button>' +
        '<button data-tab="export">تصدير</button>' +
      '</div>' +
      '<div id="filesBox"></div>';

    const box = view.querySelector('#filesBox');

    async function paint() {
      box.innerHTML = loading();
      try {
        if (state.tab === 'attach') box.innerHTML = await attachTab();
        else if (state.tab === 'export') box.innerHTML = await exportTab();
        else box.innerHTML = await importTab();
        bind();
      } catch (error) {
        box.innerHTML = failed(error);
      }
    }

    view.querySelectorAll('#filesTabs button').forEach(button => {
      button.classList.toggle('active', button.dataset.tab === state.tab);
      button.addEventListener('click', () => {
        view.querySelectorAll('#filesTabs button').forEach(b => b.classList.remove('active'));
        button.classList.add('active');
        state.tab = button.dataset.tab;
        window.Screens.files.lastTab = state.tab;
        paint();
      });
    });

    // ---------- أدوات ----------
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

    function sizeText(bytes) {
      const n = Number(bytes) || 0;
      if (n < 1024) return n + ' بايت';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' كيلو';
      return (n / (1024 * 1024)).toFixed(2) + ' ميجا';
    }

    function parseJson(text) {
      return JSON.parse(text);
    }

    // ============================================================
    // استيراد
    // ============================================================
    async function importTab() {
      return card('استيراد أصناف من ملف JSON',
          '<p class="muted" style="font-size:12.5px">الصيغة: {"items":[{"code":"CH-01","name":"شانتي جولدن باك","unit":"كجم"}]}. ' +
            'اللي موجود بالكود أو بالاسم بيتخطى — مفيش صنف قديم بيتغيّر أو بيتمسح.</p>' +
          '<div class="form-grid">' +
            field('الملف', '<input type="file" name="itemsFile" accept=".json,application/json">') +
          '</div>' +
          '<div id="itemsPreview" style="margin-top:10px"></div>' +
          '<div class="card-foot">' +
            '<button class="btn ghost" id="itemsPreviewBtn" type="button">معاينة</button>' +
            '<button class="btn" id="itemsImportBtn" type="button" disabled>أضف الأصناف</button>' +
          '</div>',
          'بيضيف بس — مش بيمسح'
        ) +
        card('استيراد فواتير من ملف JSON',
          '<p class="muted" style="font-size:12.5px">الصيغة: {"sales":[…],"purchases":[…],"collections":[…]}. ' +
            'كل فاتورة محتاجة رقمها (number) — نفس الرقم مبيترفعش مرتين.</p>' +
          '<div class="form-grid">' +
            field('الملف', '<input type="file" name="invoiceFile" accept=".json,application/json">') +
          '</div>' +
          '<div id="invoicePreview" style="margin-top:10px"></div>' +
          '<div class="card-foot">' +
            '<button class="btn ghost" id="invoicePreviewBtn" type="button">معاينة</button>' +
            '<button class="btn" id="invoiceImportBtn" type="button" disabled>استورد الفواتير</button>' +
          '</div>',
          'بيع · شراء · تحصيلات'
        ) +
        card('استيراد عروض موردين من ملف JSON',
          '<p class="muted" style="font-size:12.5px">نفس الملفات اللي بتنزل من «عروض الموردين» — ملف مورد واحد ' +
            'أو ملف كل الموردين، وتقدر تختار أكتر من ملف مرة واحدة. الصنف لازم يكون موجود بنفس الكود، ' +
            'والمورد الجديد بيتضاف لوحده. اللي متسجل قبل كده بيتخطى — مفيش عرض بيتكرر.</p>' +
          '<div class="form-grid">' +
            field('الملفات', '<input type="file" name="quotesFiles" accept=".json,application/json" multiple>') +
          '</div>' +
          '<div id="quotesPreview" style="margin-top:10px"></div>' +
          '<div class="card-foot">' +
            '<button class="btn ghost" id="quotesPreviewBtn" type="button">معاينة</button>' +
            '<button class="btn" id="quotesImportBtn" type="button" disabled>استورد العروض</button>' +
          '</div>',
          'عروض موردين — مش فواتير'
        );
    }

    // ============================================================
    // مرفقات
    // ============================================================
    async function attachTab() {
      const [attachments, purchases, expenses, collections] = await Promise.all([
        API.get('/attachments'),
        API.get('/purchases'),
        API.get('/expenses'),
        API.get('/collections'),
      ]);

      let usage = { count: 0, bytes: 0, quota: null, used: null };
      try { usage = await window.CremizaFiles.usage(); } catch (error) {}

      const purchaseOptions = purchases.slice(0, 200).map(row => ({
        value: 'purchase:' + row.id,
        label: row.number + ' — ' + row.date,
      }));
      const expenseOptions = expenses.slice(0, 200).map(row => ({
        value: 'expense:' + row.id,
        label: row.date + ' — ' + row.category + ' — ' + money(row.amount),
      }));
      const collectionOptions = collections.slice(0, 200).map(row => ({
        value: 'collection:' + row.id,
        label: row.date + ' — ' + (row.customer_name || '') + ' — ' + money(row.amount),
      }));

      const docOptions = []
        .concat(purchaseOptions.map(row => ({ value: row.value, label: 'فاتورة شراء · ' + row.label })))
        .concat(expenseOptions.map(row => ({ value: row.value, label: 'مصروف · ' + row.label })))
        .concat(collectionOptions.map(row => ({ value: row.value, label: 'تحصيل · ' + row.label })));

      const rows = attachments.map(row => [
        '<span class="num">' + esc(String(row.created_at || '').slice(0, 10)) + '</span>',
        esc(row.ref_label || row.kind || ''),
        esc(row.name),
        sizeText(row.size),
        '<button class="btn small ghost" type="button" data-open="' + esc(row.id) + '">افتح</button> ' +
          '<button class="btn small ghost" type="button" data-del="' + esc(row.id) + '">امسح</button>',
      ]);

      const percent = usage.quota ? Math.round((usage.used / usage.quota) * 100) : null;
      const warn = percent !== null && percent >= 80;

      return card('أضف مرفق',
          '<p class="muted" style="font-size:12.5px">صورة أو PDF على فاتورة شراء أو مصروف أو تحصيل. ' +
            'بيتخزن على الجهاز ويفضل موجود بعد قفل التطبيق.</p>' +
          '<div class="form-grid">' +
            field('المستند', '<select name="attachDoc">' +
              options(docOptions, '', docOptions.length ? 'اختار المستند' : 'مفيش مستندات لسه') +
              '</select>') +
            field('الملف', '<input type="file" name="attachFile" accept="image/*,application/pdf" capture="environment">') +
          '</div>' +
          '<div id="attachMsg" style="margin-top:10px"></div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12px">صورة من الكاميرا أو ملف من الجهاز</span>' +
            '<button class="btn" id="attachBtn" type="button">أضف المرفق</button>' +
          '</div>'
        ) +
        card('المرفقات',
          table(['التاريخ', 'المستند', 'الملف', 'الحجم', ''], rows, {
            empty: 'مفيش مرفقات لسه',
            hideOnPhone: [3],
          }),
          attachments.length + ' مرفق'
        ) +
        card('مساحة التخزين',
          '<div class="rows">' +
            line('عدد المرفقات', String(usage.count)) +
            line('حجم المرفقات', sizeText(usage.bytes)) +
            (usage.used !== null ? line('المستخدم من المتصفح', sizeText(usage.used)) : '') +
            (usage.quota ? line('المتاح للمتصفح', sizeText(usage.quota), 'total') : '') +
          '</div>' +
          (warn
            ? notice('المساحة قربت تخلص (' + percent + '% مستخدمة) — نزّل نسخة من المرفقات وامسح القديم.', 'bad')
            : notice('المساحة كويسة' + (percent !== null ? ' (' + percent + '% مستخدمة)' : ''), '')),
          'كل حاجة على الجهاز'
        );
    }

    // ============================================================
    // تصدير
    // ============================================================
    async function exportTab() {
      const sections = [
        ['all', 'كل البيانات'],
        ['items', 'الأصناف'],
        ['customers', 'العملاء'],
        ['suppliers', 'الموردين'],
        ['sales', 'فواتير البيع'],
        ['purchases', 'فواتير الشراء'],
        ['collections', 'التحصيلات'],
        ['expenses', 'المصاريف'],
        ['supplier_quotes', 'عروض الموردين'],
      ];

      const buttons = sections.map(pair =>
        '<button class="btn small ghost" type="button" data-export="' + pair[0] + '">' + pair[1] + '</button>'
      ).join(' ');

      return card('تصدير البيانات (JSON)',
          '<p class="muted" style="font-size:12.5px">كل قسم بينزل ملف JSON لوحده، و«كل البيانات» بينزل ملف واحد فيه كل حاجة.</p>' +
          '<div class="card-foot" style="flex-wrap:wrap;gap:8px">' + buttons + '</div>'
        ) +
        card('تصدير التقارير (JSON)',
          '<p class="muted" style="font-size:12.5px">تقرير النهاردة، ملخص الشهر، الأرصدة، قيمة المخزن، أسعار الموردين، أعمار الديون، وتدفق الفلوس — في ملف JSON واحد.</p>' +
          '<div class="card-foot">' +
            '<button class="btn" type="button" data-export="reports">نزّل التقارير</button>' +
          '</div>'
        ) +
        card('نسخة المرفقات',
          '<p class="muted" style="font-size:12.5px">المرفقات (صور وPDF) بتتحفظ في ملف JSON لوحدها بالـbase64. ' +
            'نزّلها كل فترة، وتقدر ترجّعها على أي جهاز.</p>' +
          '<div id="attachBackupMsg" style="margin-top:8px"></div>' +
          '<div class="form-grid" style="margin-top:8px">' +
            field('ملف المرفقات', '<input type="file" name="attachBackupFile" accept=".json,application/json">') +
          '</div>' +
          '<div class="card-foot" style="flex-wrap:wrap;gap:8px">' +
            '<button class="btn" type="button" id="attachExportBtn">نزّل المرفقات</button>' +
            '<button class="btn ghost" type="button" id="attachImportBtn">رجّع المرفقات</button>' +
          '</div>'
        );
    }

    // ============================================================
    // الربط
    // ============================================================
    function bind() {
      // ---------- استيراد أصناف ----------
      const itemsFile = box.querySelector('[name="itemsFile"]');
      const itemsPreviewBox = box.querySelector('#itemsPreview');
      const itemsPreviewBtn = box.querySelector('#itemsPreviewBtn');
      const itemsImportBtn = box.querySelector('#itemsImportBtn');
      let pendingItems = [];

      if (itemsPreviewBtn) {
        itemsPreviewBtn.addEventListener('click', async () => {
          itemsPreviewBox.innerHTML = '';
          itemsImportBtn.disabled = true;
          pendingItems = [];

          const file = itemsFile && itemsFile.files && itemsFile.files[0];
          if (!file) {
            itemsPreviewBox.innerHTML = notice('اختار الملف الأول.', 'warn');
            return;
          }

          let rows;
          try {
            const parsed = parseJson(await file.text());
            rows = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : []);
            if (!rows.length) throw new Error('الملف مفيهوش أي أصناف');
          } catch (error) {
            itemsPreviewBox.innerHTML = notice('مش قادر أقرا الملف: ' + esc(error.message), 'bad');
            return;
          }

          const existing = await API.get('/items');
          const codes = {};
          const names = {};
          for (const item of existing) {
            codes[String(item.code || '').toUpperCase()] = true;
            names[String(item.name || '').trim()] = true;
          }

          const fresh = [];
          const dupes = [];
          for (const row of rows) {
            const name = String((row && row.name) || '').trim();
            const code = String((row && row.code) || '').trim().toUpperCase();
            if (!name) { dupes.push({ code: code, name: '—', reason: 'من غير اسم' }); continue; }
            if (code && codes[code]) { dupes.push({ code: code, name: name, reason: 'الكود موجود' }); continue; }
            if (names[name]) { dupes.push({ code: code, name: name, reason: 'الاسم موجود' }); continue; }
            fresh.push({ code: code, name: name, unit: String((row && row.unit) || 'كجم') });
            if (code) codes[code] = true;
            names[name] = true;
          }

          pendingItems = rows;

          itemsPreviewBox.innerHTML =
            '<div class="rows">' +
              line('أصناف في الملف', String(rows.length)) +
              line('هيتضاف', '<span class="num pos">' + String(fresh.length) + '</span>') +
              line('موجود وهيتخطى', String(dupes.length), dupes.length ? 'total' : '') +
            '</div>' +
            (fresh.length
              ? '<div style="margin-top:10px">' + table(['الكود', 'الصنف', 'الوحدة'], fresh.slice(0, 20).map(row => [
                  row.code ? '<span class="tag grey">' + esc(row.code) + '</span>' : '<span class="muted">تلقائي</span>',
                  esc(row.name),
                  esc(row.unit),
                ]), { hideOnPhone: [2] }) + '</div>'
              : notice('كل الأصناف اللي في الملف موجودة بالفعل.', 'warn')) +
            (dupes.length
              ? '<div style="margin-top:10px">' + table(['الكود', 'الصنف', 'السبب'], dupes.slice(0, 10).map(row => [
                  row.code ? '<span class="tag grey">' + esc(row.code) + '</span>' : '<span class="muted">—</span>',
                  esc(row.name),
                  esc(row.reason),
                ]), { hideOnPhone: [0] }) + '</div>'
              : '');

          itemsImportBtn.disabled = fresh.length === 0;
        });
      }

      if (itemsImportBtn) {
        itemsImportBtn.addEventListener('click', async () => {
          if (!pendingItems.length) return;
          itemsImportBtn.disabled = true;
          itemsImportBtn.textContent = 'بيضيف…';
          try {
            const result = await API.post('/items/import', { items: pendingItems });
            itemsPreviewBox.innerHTML =
              notice('اتضاف ' + result.added_count + ' صنف، واتخطى ' + result.skipped_count + '.', 'ok');
            pendingItems = [];
            toast('اتضاف ' + result.added_count + ' صنف');
          } catch (error) {
            itemsPreviewBox.innerHTML = notice('مش اتحفظ: ' + esc(error.message), 'bad');
          } finally {
            itemsImportBtn.disabled = false;
            itemsImportBtn.textContent = 'أضف الأصناف';
          }
        });
      }

      // ---------- استيراد فواتير ----------
      const invoiceFile = box.querySelector('[name="invoiceFile"]');
      const invoicePreviewBox = box.querySelector('#invoicePreview');
      const invoicePreviewBtn = box.querySelector('#invoicePreviewBtn');
      const invoiceImportBtn = box.querySelector('#invoiceImportBtn');
      let pendingInvoices = null;

      if (invoicePreviewBtn) {
        invoicePreviewBtn.addEventListener('click', async () => {
          invoicePreviewBox.innerHTML = '';
          invoiceImportBtn.disabled = true;
          pendingInvoices = null;

          const file = invoiceFile && invoiceFile.files && invoiceFile.files[0];
          if (!file) {
            invoicePreviewBox.innerHTML = notice('اختار الملف الأول.', 'warn');
            return;
          }

          let payload;
          try {
            payload = parseJson(await file.text());
          } catch (error) {
            invoicePreviewBox.innerHTML = notice('الملف مش JSON سليم: ' + esc(error.message), 'bad');
            return;
          }

          const sales = Array.isArray(payload.sales) ? payload.sales : [];
          const purchases = Array.isArray(payload.purchases) ? payload.purchases : [];
          const collections = Array.isArray(payload.collections) ? payload.collections : [];

          if (!sales.length && !purchases.length && !collections.length) {
            invoicePreviewBox.innerHTML = notice('الملف مفيهوش sales ولا purchases ولا collections.', 'warn');
            return;
          }

          const [oldSales, oldPurchases, oldCollections] = await Promise.all([
            API.get('/sales'),
            API.get('/purchases'),
            API.get('/collections'),
          ]);

          const saleNumbers = {};
          for (const row of oldSales) saleNumbers[String(row.number || '').trim().toLowerCase()] = true;
          const purchaseNumbers = {};
          for (const row of oldPurchases) purchaseNumbers[String(row.number || '').trim().toLowerCase()] = true;

          const saleFresh = sales.filter(row => row && row.number && !saleNumbers[String(row.number).trim().toLowerCase()]);
          const saleDup = sales.length - saleFresh.length;
          const purchaseFresh = purchases.filter(row => row && row.number && !purchaseNumbers[String(row.number).trim().toLowerCase()]);
          const purchaseDup = purchases.length - purchaseFresh.length;

          const collectionFresh = collections.filter(row => {
            if (!row) return false;
            return !oldCollections.some(old =>
              old.date === String(row.date || '') &&
              Math.abs(Number(old.amount) - Number(row.amount)) < 0.009);
          });

          pendingInvoices = payload;

          invoicePreviewBox.innerHTML =
            '<div class="rows">' +
              line('فواتير بيع', sales.length + ' (جديد ' + saleFresh.length + ')') +
              line('فواتير شراء', purchases.length + ' (جديد ' + purchaseFresh.length + ')') +
              line('تحصيلات', collections.length + ' (جديد ' + collectionFresh.length + ')') +
              line('هيتخطى (مكرر أو من غير رقم)', String(saleDup + purchaseDup), 'total') +
            '</div>' +
            (saleFresh.length || purchaseFresh.length
              ? '<div style="margin-top:10px">' + table(['النوع', 'الرقم', 'التاريخ'], []
                  .concat(saleFresh.slice(0, 8).map(row => ['بيع', '<span class="tag grey">' + esc(row.number) + '</span>', esc(row.date || '')]))
                  .concat(purchaseFresh.slice(0, 8).map(row => ['شراء', '<span class="tag grey">' + esc(row.number) + '</span>', esc(row.date || '')])),
                  { hideOnPhone: [2] }) + '</div>'
              : notice('مفيش فواتير جديدة في الملف.', 'warn'));

          invoiceImportBtn.disabled = (saleFresh.length + purchaseFresh.length + collectionFresh.length) === 0;
        });
      }

      if (invoiceImportBtn) {
        invoiceImportBtn.addEventListener('click', async () => {
          if (!pendingInvoices) return;
          invoiceImportBtn.disabled = true;
          invoiceImportBtn.textContent = 'بيستورد…';
          try {
            const result = await API.post('/invoices/import', pendingInvoices);
            const ok = result.sales.added.length + result.purchases.added.length + result.collections.added.length;
            const bad = result.sales.rejected.length + result.purchases.rejected.length + result.collections.rejected.length;

            const rejectRows = []
              .concat(result.sales.rejected.map(row => ['بيع', esc(row.number || '—'), esc(row.reason)]))
              .concat(result.purchases.rejected.map(row => ['شراء', esc(row.number || '—'), esc(row.reason)]))
              .concat(result.collections.rejected.map(row => ['تحصيل', esc(row.date || '—'), esc(row.reason)]));

            invoicePreviewBox.innerHTML =
              notice('اتضاف ' + ok + '، واترفض ' + bad + '.', ok ? 'ok' : 'warn') +
              '<div class="rows" style="margin-top:8px">' +
                line('فواتير بيع اتضافت', String(result.sales.added.length)) +
                line('فواتير شراء اتضافت', String(result.purchases.added.length)) +
                line('تحصيلات اتضافت', String(result.collections.added.length)) +
                line('اترفض', String(bad), bad ? 'total' : '') +
              '</div>' +
              (rejectRows.length
                ? '<div style="margin-top:10px">' + table(['النوع', 'الرقم', 'السبب'], rejectRows.slice(0, 20), {
                    hideOnPhone: [1],
                  }) + '</div>'
                : '');
            pendingInvoices = null;
            toast('الاستيراد خلص');
          } catch (error) {
            invoicePreviewBox.innerHTML = notice('الاستيراد وقف: ' + esc(error.message), 'bad');
          } finally {
            invoiceImportBtn.disabled = false;
            invoiceImportBtn.textContent = 'استورد الفواتير';
          }
        });
      }

      // ---------- استيراد عروض موردين ----------
      const quotesInput = box.querySelector('[name="quotesFiles"]');
      const quotesBox = box.querySelector('#quotesPreview');
      const quotesPreviewBtn = box.querySelector('#quotesPreviewBtn');
      const quotesImportBtn = box.querySelector('#quotesImportBtn');
      let pendingQuotes = null;

      function flattenQuoteFiles(files) {
        const groups = [];
        for (const file of files) {
          if (file && Array.isArray(file.suppliers)) {
            for (const inner of file.suppliers) {
              if (inner && inner.supplier && Array.isArray(inner.quotes)) groups.push(inner);
            }
          } else if (file && file.supplier && Array.isArray(file.quotes)) {
            groups.push(file);
          }
        }
        return groups;
      }

      if (quotesPreviewBtn) {
        quotesPreviewBtn.addEventListener('click', async () => {
          quotesBox.innerHTML = '';
          quotesImportBtn.disabled = true;
          pendingQuotes = null;

          const picked = quotesInput && quotesInput.files ? [...quotesInput.files] : [];
          if (!picked.length) {
            quotesBox.innerHTML = notice('اختار ملف أو أكتر الأول.', 'warn');
            return;
          }

          const parsed = [];
          for (const file of picked) {
            try {
              parsed.push(parseJson(await file.text()));
            } catch (error) {
              quotesBox.innerHTML = notice('الملف «' + esc(file.name) + '» مش JSON سليم.', 'bad');
              return;
            }
          }

          const groups = flattenQuoteFiles(parsed);
          if (!groups.length) {
            quotesBox.innerHTML = notice('مفيش عروض موردين في الملفات دي — اتأكد إنها الملفات اللي بتنزل من «عروض الموردين».', 'warn');
            return;
          }

          const [oldQuotes, items, suppliers] = await Promise.all([
            API.get('/supplier-quotes'),
            API.get('/items'),
            API.get('/suppliers'),
          ]);

          const itemCodes = {};
          for (const item of items) itemCodes[item.code] = true;

          const flat = text => String(text || '').replace(/\s+/g, ' ').trim();
          function resolveSupplier(group) {
            const code = String((group.supplier && group.supplier.code) || '').trim().toUpperCase();
            const name = String((group.supplier && group.supplier.name) || '').trim();
            const byCode = code ? suppliers.find(row => row.code === code) : null;
            if (byCode) return { code: byCode.code, name: byCode.name, isNew: false };
            const byName = name ? suppliers.find(row => flat(row.name) === flat(name)) : null;
            if (byName) return { code: byName.code, name: byName.name, isNew: false };
            return { code: code, name: name, isNew: true };
          }

          let total = 0;
          let dup = 0;
          let missingItem = 0;
          const perSupplier = [];

          for (const group of groups) {
            const who = resolveSupplier(group);
            const code = who.code;
            let fresh = 0;
            for (const raw of group.quotes) {
              total += 1;
              const itemCode = String((raw && raw.item_code) || '').trim().toUpperCase();
              if (!itemCodes[itemCode]) { missingItem += 1; continue; }
              const isDup = oldQuotes.some(old =>
                String(old.supplier_code) === code &&
                String(old.item_code) === itemCode &&
                String(old.pack_unit || '') === String((raw.pack_unit || raw.unit) || '') &&
                String(old.date) === String((raw && raw.date) || '') &&
                Math.abs(Number(old.price_per_kg) - Number(raw && raw.price_per_kg)) < 0.005);
              if (isDup) dup += 1;
              else fresh += 1;
            }
            perSupplier.push([
              esc(code || 'جديد'),
              esc(who.name || '—') + (who.isNew ? ' <span class="tag">مورد جديد</span>' : ''),
              String(group.quotes.length),
              String(fresh),
            ]);
          }

          pendingQuotes = parsed;

          quotesBox.innerHTML =
            '<div class="rows">' +
              line('ملفات', String(picked.length)) +
              line('موردين', String(groups.length)) +
              line('عروض في الملفات', String(total)) +
              line('جديد هيتضاف', String(total - dup - missingItem)) +
              line('متسجل قبل كده (هيتخطى)', String(dup), dup ? 'total' : '') +
              (missingItem ? line('صنفه مش موجود (هيتخطى)', String(missingItem), 'total') : '') +
            '</div>' +
            '<div style="margin-top:10px">' +
              table(['المورد', 'الاسم', 'عروض', 'جديد'], perSupplier, { hideOnPhone: [1] }) +
            '</div>';

          quotesImportBtn.disabled = (total - dup - missingItem) === 0;
        });
      }

      if (quotesImportBtn) {
        quotesImportBtn.addEventListener('click', async () => {
          if (!pendingQuotes) return;
          quotesImportBtn.disabled = true;
          quotesImportBtn.textContent = 'بيستورد…';
          try {
            const result = await API.post('/supplier-quotes/import', { files: pendingQuotes });

            const skipRows = result.skipped.map(row =>
              [esc(row.supplier || '—'), esc(row.item || '—'), esc(row.date || '—'), esc(row.reason)]);

            quotesBox.innerHTML =
              notice('اتضاف ' + result.added_count + ' عرض، واتخطى ' + result.skipped_count + '.',
                result.added_count ? 'ok' : 'warn') +
              '<div class="rows" style="margin-top:8px">' +
                line('عروض اتضافت', String(result.added_count)) +
                line('اتخطى', String(result.skipped_count), result.skipped_count ? 'total' : '') +
                (result.suppliers_created.length
                  ? line('موردين جدد اتضافوا', result.suppliers_created.join(' · '))
                  : '') +
              '</div>' +
              (skipRows.length
                ? '<div style="margin-top:10px">' + table(['المورد', 'الصنف', 'التاريخ', 'السبب'], skipRows.slice(0, 20), {
                    hideOnPhone: [2],
                  }) + '</div>'
                : '');
            pendingQuotes = null;
            toast('الاستيراد خلص');
          } catch (error) {
            quotesBox.innerHTML = notice('الاستيراد وقف: ' + esc(error.message), 'bad');
          } finally {
            quotesImportBtn.disabled = false;
            quotesImportBtn.textContent = 'استورد العروض';
          }
        });
      }

      // ---------- إضافة مرفق ----------
      const attachBtn = box.querySelector('#attachBtn');
      if (attachBtn) {
        attachBtn.addEventListener('click', async () => {
          const msg = box.querySelector('#attachMsg');
          msg.innerHTML = '';
          const docValue = box.querySelector('[name="attachDoc"]').value;
          const file = box.querySelector('[name="attachFile"]').files[0];

          if (!docValue) { msg.innerHTML = notice('اختار المستند الأول.', 'warn'); return; }
          if (!file) { msg.innerHTML = notice('اختار صورة أو PDF.', 'warn'); return; }
          if (file.size > 8 * 1024 * 1024) {
            msg.innerHTML = notice('الملف أكبر من ٨ ميجا — صوّره بجودة أقل أو اقصّه.', 'bad');
            return;
          }

          const parts = docValue.split(':');
          const kind = parts[0];
          const refId = Number(parts[1]);

          attachBtn.disabled = true;
          attachBtn.textContent = 'بيرفع…';
          try {
            const id = 'att-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
            await window.CremizaFiles.put(id, file, { kind: kind, ref_id: refId, name: file.name });
            await API.post('/attachments', {
              kind: kind,
              ref_id: refId,
              ref_label: box.querySelector('[name="attachDoc"]').selectedOptions[0].textContent.slice(0, 90),
              name: file.name,
              mime: file.type,
              size: file.size,
            });
            toast('اتضاف المرفق');
            await paint();
          } catch (error) {
            msg.innerHTML = notice('مش اتحفظ: ' + esc(error.message), 'bad');
          } finally {
            attachBtn.disabled = false;
            attachBtn.textContent = 'أضف المرفق';
          }
        });
      }

      // ---------- فتح / مسح مرفق ----------
      box.querySelectorAll('[data-open]').forEach(button => {
        button.addEventListener('click', async () => {
          const id = button.dataset.open;
          try {
            const row = await window.CremizaFiles.get(id);
            if (!row || !row.blob) { toast('الملف مش موجود على الجهاز', 'bad'); return; }
            const url = URL.createObjectURL(row.blob);
            const overlay = document.createElement('div');
            overlay.className = 'print-overlay';
            overlay.style.display = 'flex';
            overlay.style.alignItems = 'flex-start';
            overlay.innerHTML =
              '<div class="print-bar">' +
                '<button class="btn small" id="fileClose">قفل</button>' +
                '<a class="btn small ghost" href="' + url + '" download="' + esc(row.meta && row.meta.name || 'file') + '">نزّل</a>' +
              '</div>' +
              (String(row.blob.type).indexOf('image') === 0
                ? '<img src="' + url + '" style="max-width:100%;margin:auto;display:block;border-radius:12px" alt="">'
                : '<iframe src="' + url + '" style="width:100%;height:80vh;border:0;border-radius:12px"></iframe>');
            document.body.appendChild(overlay);
            overlay.querySelector('#fileClose').addEventListener('click', () => {
              URL.revokeObjectURL(url);
              overlay.remove();
            });
          } catch (error) {
            toast('مش قادر أفتح الملف', 'bad');
          }
        });
      });

      box.querySelectorAll('[data-del]').forEach(button => {
        button.addEventListener('click', async () => {
          const id = button.dataset.del;
          if (!window.confirm('تمسح المرفق ده من الجهاز؟')) return;
          try {
            await window.CremizaFiles.remove(id);
            await API.post('/attachments/remove', { id: id });
            toast('اتمسح');
            await paint();
          } catch (error) {
            toast('مش اتمسح: ' + error.message, 'bad');
          }
        });
      });

      // ---------- تصدير ----------
      box.querySelectorAll('[data-export]').forEach(button => {
        button.addEventListener('click', async () => {
          const kind = button.dataset.export;
          try {
            if (kind === 'reports') {
              const data = await API.get('/export/reports');
              downloadJson('cremiza-reports-' + today() + '.json', data);
              toast('اتنزّل ملف التقارير');
              return;
            }
            const data = await API.get('/export', { kind: kind });
            downloadJson('cremiza-' + kind + '-' + today() + '.json', data);
            toast('اتنزّل الملف');
          } catch (error) {
            toast('مش قادر أصدّر: ' + error.message, 'bad');
          }
        });
      });

      // ---------- نسخة المرفقات ----------
      const attachExportBtn = box.querySelector('#attachExportBtn');
      if (attachExportBtn) {
        attachExportBtn.addEventListener('click', async () => {
          const msg = box.querySelector('#attachBackupMsg');
          attachExportBtn.disabled = true;
          attachExportBtn.textContent = 'بيجهّز…';
          try {
            const files = await window.CremizaFiles.exportAll();
            if (!files.length) { msg.innerHTML = notice('مفيش مرفقات تتنزّل.', 'warn'); return; }
            downloadJson('cremiza-attachments-' + today() + '.json', {
              type: 'cremiza-attachments',
              version: 1,
              generated_at: new Date().toISOString(),
              files: files,
            });
            msg.innerHTML = notice('اتنزّل ' + files.length + ' مرفق.', 'ok');
          } catch (error) {
            msg.innerHTML = notice('مش قادر أنزّل: ' + esc(error.message), 'bad');
          } finally {
            attachExportBtn.disabled = false;
            attachExportBtn.textContent = 'نزّل المرفقات';
          }
        });
      }

      const attachImportBtn = box.querySelector('#attachImportBtn');
      if (attachImportBtn) {
        attachImportBtn.addEventListener('click', async () => {
          const msg = box.querySelector('#attachBackupMsg');
          const file = box.querySelector('[name="attachBackupFile"]').files[0];
          if (!file) { msg.innerHTML = notice('اختار ملف المرفقات الأول.', 'warn'); return; }
          try {
            const parsed = JSON.parse(await file.text());
            const files = Array.isArray(parsed) ? parsed : (parsed.files || []);
            const added = await window.CremizaFiles.importAll(files);
            msg.innerHTML = notice('اترجّع ' + added + ' مرفق.', 'ok');
            toast('اترجّعت المرفقات');
          } catch (error) {
            msg.innerHTML = notice('مش قادر أرجّع: ' + esc(error.message), 'bad');
          }
        });
      }
    }

    await paint();
  },
};

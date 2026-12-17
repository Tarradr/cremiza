/*
  settings.js — الإعدادات والنسخة الاحتياطية.

  النسخة دي بتشتغل كلها جوه المتصفح، يعني البيانات على الجهاز نفسه:
  لو مسحت بيانات المتصفح أو غيّرت الموبايل، البيانات بتروح معاهم.
  عشان كده أهم حاجة هنا: تصدير ملف، واسترجاعه بعدين.

  والرصيد الافتتاحي: الفلوس اللي كانت معاك قبل ما تبدأ بالنظام.
  من غيره رقم «فلوس في الخزينة» بيطلع ناقص بقيمة اللي دفعته قبل كده.
*/

window.Screens = window.Screens || {};

window.Screens.settings = {
  title: 'الإعدادات',

  async render(view) {
    const [settings, cashBox, info] = await Promise.all([
      API.get('/settings'),
      API.get('/money'),
      Promise.resolve(window.CremizaData.info()),
    ]);

    const size = info.bytes > 1024 * 1024
      ? (info.bytes / (1024 * 1024)).toFixed(1) + ' ميجا'
      : Math.max(1, Math.round(info.bytes / 1024)) + ' كيلو';

    const counts = table(
      ['الحاجة', 'العدد'],
      [
        ['الأصناف', num(info.items, 'qty')],
        ['العملاء', num(info.customers, 'qty')],
        ['الموردين', num(info.suppliers, 'qty')],
        ['فواتير البيع', num(info.sales, 'qty')],
        ['فواتير الشراء', num(info.purchases, 'qty')],
        ['الباتشات', num(info.batches, 'qty')],
      ],
      { empty: 'لسه مفيش بيانات' }
    );

    const openingRows = (cashBox.accounts || []).map(account => (
      '<div class="field"><label>' + esc(account.method) + '</label>' +
        '<input type="number" step="0.01" name="opening:' + esc(account.method) + '"' +
        ' value="' + esc(account.opening) + '">' +
      '</div>'
    )).join('');

    view.innerHTML =
      card(
        'بيانات الشركة',
        '<form id="companyForm">' +
          '<div class="form-grid">' +
            field('اسم الشركة', '<input type="text" name="company_name" value="' + esc(settings.company_name || '') + '">') +
            field('العملة', '<input type="text" name="currency" value="' + esc(settings.currency || 'ج.م') + '">') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12px">الاسم ده هو اللي بيطلع على الفاتورة</span>' +
            '<button type="submit" class="btn" id="saveCompany">حفظ</button>' +
          '</div>' +
        '</form>'
      ) +
      card(
        'الرصيد الافتتاحي للخزينة',
        '<p class="muted" style="font-size:12.5px">الفلوس اللي كانت معاك قبل ما تبدأ بالنظام — ' +
          'نقدي، وإنستا باي، ومحفظة. بتتزاد على الحركة عشان رقم الخزينة يطلع صح.</p>' +
        '<form id="openingForm">' +
          '<div class="form-grid">' + openingRows + '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12px">المجموع الحالي: ' +
              money(cashBox.total) + ' ' + esc(CURRENCY) + '</span>' +
            '<button type="submit" class="btn" id="saveOpening">حفظ</button>' +
          '</div>' +
        '</form>'
      ) +
      card(
        'بياناتك فين',
        '<p class="muted" style="font-size:13px">البيانات محفوظة جوه المتصفح على الجهاز ده لوحده ' +
          '(مساحتها دلوقتي ' + esc(size) + '). مفيش سيرفر ومفيش نت — ولو مسحت بيانات المتصفح ' +
          'أو فتحت اللينك من موبايل تاني، هتلاقي نظام فاضي. عشان كده نزّل نسخة كل يوم شغل.</p>' +
        counts,
        'الجهاز ده بس'
      ) +
      card(
        'نزّل نسخة احتياطية',
        '<p class="muted" style="font-size:13px">هيتنزّل ملف واحد فيه كل حاجة: الأصناف والعملاء ' +
          'والفواتير والباتشات وحركة الفلوس. احفظه في الدرايف أو ابعته لنفسك على واتساب.</p>' +
        '<div class="card-foot">' +
          '<button class="btn" id="exportButton" type="button">نزّل النسخة</button>' +
        '</div>'
      ) +
      card(
        'رجّع نسخة قديمة',
        '<p class="muted" style="font-size:13px">اختار ملف النسخة اللي نزّلته قبل كده. ' +
          'البيانات اللي على الجهاز هتتستبدل باللي في الملف.</p>' +
        '<div class="form-grid">' +
          field('ملف النسخة', '<input type="file" name="file" accept=".json,application/json">') +
        '</div>' +
        '<div id="importError" style="margin-top:10px"></div>' +
        '<div class="card-foot">' +
          '<button class="btn ghost" id="importButton" type="button">رجّع النسخة</button>' +
        '</div>'
      ) +
      card(
        'استيراد أصناف من ملف',
        '<p class="muted" style="font-size:13px">اختار ملف JSON فيه قائمة أصناف (كود واسم ووحدة). ' +
          'اللي مش موجود بيتضاف، واللي موجود بالفعل بيتخطى — مفيش أي صنف قديم بيتغيّر أو بيتمسح.</p>' +
        '<div class="form-grid">' +
          field('ملف الأصناف', '<input type="file" name="itemsFile" accept=".json,application/json">') +
        '</div>' +
        '<div id="itemsPreview" style="margin-top:10px"></div>' +
        '<div class="card-foot">' +
          '<button class="btn ghost" id="itemsPreviewBtn" type="button">معاينة</button>' +
          '<button class="btn" id="itemsImportBtn" type="button" disabled>أضف الأصناف</button>' +
        '</div>',
        'بيضيف بس — مش بيمسح'
      ) +
      card(
        'التطبيق على الموبايل',
        '<div class="rows">' +
          line('الحالة', '<span id="installState">بنتأكد…</span>') +
          line('نسخة النظام', esc(window.CremizaPWA ? window.CremizaPWA.version : '—')) +
        '</div>' +
        '<div class="card-foot">' +
          '<button class="btn" id="installButton" type="button">ثبّت التطبيق</button>' +
          '<button class="btn small ghost" id="updateButton" type="button">شوف لو فيه تحديث</button>' +
        '</div>' +
        '<p class="muted" style="font-size:12.5px;margin-top:10px">' +
          'لو الزرار مش عارض نافذة التثبيت، اعملها من قايمة المتصفح: ' +
          'آيفون Safari ← زرار المشاركة ← «إضافة إلى الشاشة الرئيسية» · ' +
          'أندرويد Chrome ← ⋮ ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p>' +
        '<p class="muted" style="font-size:12.5px;margin-top:6px">' +
          'بعد أول فتحة والنت شغال، البرنامج بيفتح أوفلاين من الأيقونة، ' +
          'والبيانات اللي على الجهاز مبتتمسحش مع التحديث.</p>'
      ) +
      card(
        'امسح كل حاجة',
        '<p class="muted" style="font-size:13px">بيرجّع النظام فاضي زي أول مرة. ' +
          'نزّل نسخة احتياطية الأول.</p>' +
        '<div class="card-foot">' +
          '<button class="btn ghost" id="resetButton" type="button">مسح البيانات</button>' +
        '</div>'
      );

    // ---------- اسم الشركة والعملة ----------
    const companyForm = view.querySelector('#companyForm');
    companyForm.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        const saved = await API.post('/settings', {
          company_name: companyForm.querySelector('[name="company_name"]').value.trim() || 'كريميزا',
          currency: companyForm.querySelector('[name="currency"]').value.trim() || 'ج.م',
        });
        setCurrency(saved.currency);
        toast('اتحفظت بيانات الشركة');
        await window.Screens.settings.render(view);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });

    // ---------- الرصيد الافتتاحي ----------
    const openingForm = view.querySelector('#openingForm');
    openingForm.addEventListener('submit', async event => {
      event.preventDefault();
      const opening = {};
      openingForm.querySelectorAll('input[name^="opening:"]').forEach(input => {
        opening[input.name.replace('opening:', '')] = Number(input.value) || 0;
      });
      try {
        await API.post('/money/opening', { opening: opening });
        toast('اتحفظ الرصيد الافتتاحي');
        await window.Screens.settings.render(view);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });

    // ---------- التثبيت والتحديث ----------
    const installButton = view.querySelector('#installButton');
    const updateButton = view.querySelector('#updateButton');
    const installState = view.querySelector('#installState');
    const pwa = window.CremizaPWA;

    function paintInstall() {
      if (!installState) return;
      if (pwa && pwa.installed()) {
        installState.innerHTML = '<span class="num pos">متثبت على الشاشة</span>';
        if (installButton) installButton.disabled = true;
        return;
      }
      if (pwa && pwa.canInstall()) {
        installState.innerHTML = '<span class="num pos">جاهز للتثبيت</span>';
        if (installButton) installButton.disabled = false;
        return;
      }
      installState.innerHTML = '<span class="muted">مفتوح في المتصفح — التثبيت من قايمة المتصفح</span>';
      if (installButton) installButton.disabled = false;
    }

    paintInstall();
    if (pwa && pwa.watch) {
      const stop = pwa.watch(paintInstall);
      window.addEventListener('hashchange', stop, { once: true });
    }

    if (installButton) {
      installButton.addEventListener('click', async () => {
        if (!pwa) {
          toast('التثبيت بيتعمل من قايمة المتصفح', 'warn');
          return;
        }
        if (pwa.installed()) {
          toast('التطبيق متثبت خلاص على الشاشة');
          return;
        }
        const result = await pwa.install();
        if (result.ok) toast('اتثبت — هتلاقي الأيقونة على الشاشة الرئيسية');
        else if (result.reason === 'unavailable') {
          toast('المتصفح مش عارض نافذة التثبيت دلوقتي — استعمل قايمة المتصفح (⋮ ← إضافة إلى الشاشة الرئيسية)', 'warn');
        } else if (result.reason === 'dismissed') {
          toast('التثبيت اتقفل — تقدر تجربه تاني في أي وقت', 'warn');
        }
        paintInstall();
      });
    }

    if (updateButton) {
      updateButton.addEventListener('click', async () => {
        if (!pwa) return;
        updateButton.disabled = true;
        updateButton.textContent = 'بيدور…';
        const result = await pwa.checkForUpdate();
        updateButton.disabled = false;
        updateButton.textContent = 'شوف لو فيه تحديث';
        if (result.waiting) toast('فيه تحديث نازل — دوس «حدّث دلوقتي» في الشريط اللي فوق');
        else if (result.ok) toast('إنت على أحدث نسخة');
        else toast('مش قادر يفحص التحديث دلوقتي — اتأكد من النت', 'warn');
      });
    }

    // ---------- استيراد أصناف ----------
    const itemsFile = view.querySelector('[name="itemsFile"]');
    const itemsPreviewBox = view.querySelector('#itemsPreview');
    const itemsImportBtn = view.querySelector('#itemsImportBtn');
    const itemsPreviewBtn = view.querySelector('#itemsPreviewBtn');
    let pendingItems = [];

    function readItemRows(text) {
      const data = JSON.parse(text);
      const rows = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : []);
      if (!rows.length) throw new Error('الملف مفيهوش أي أصناف');
      return rows;
    }

    async function previewItems() {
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
        rows = readItemRows(await file.text());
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
        if (!name) {
          dupes.push({ code: code, name: '—', reason: 'من غير اسم' });
          continue;
        }
        if (code && codes[code]) {
          dupes.push({ code: code, name: name, reason: 'الكود موجود' });
          continue;
        }
        if (names[name]) {
          dupes.push({ code: code, name: name, reason: 'الاسم موجود' });
          continue;
        }
        fresh.push({ code: code, name: name, unit: String((row && row.unit) || 'كجم') });
        if (code) codes[code] = true;
        names[name] = true;
      }

      pendingItems = rows;

      const freshRows = fresh.slice(0, 20).map(row => [
        row.code ? '<span class="tag grey">' + esc(row.code) + '</span>' : '<span class="muted">تلقائي</span>',
        esc(row.name),
        esc(row.unit),
      ]);

      const dupeRows = dupes.slice(0, 10).map(row => [
        row.code ? '<span class="tag grey">' + esc(row.code) + '</span>' : '<span class="muted">—</span>',
        esc(row.name),
        esc(row.reason),
      ]);

      itemsPreviewBox.innerHTML =
        '<div class="rows">' +
          line('أصناف في الملف', String(rows.length)) +
          line('هيتضاف', '<span class="num pos">' + String(fresh.length) + '</span>') +
          line('موجود وهيتخطى', String(dupes.length), dupes.length ? 'total' : '') +
        '</div>' +
        (fresh.length
          ? '<div style="margin-top:10px">' + table(['الكود', 'الصنف', 'الوحدة'], freshRows, {
              hideOnPhone: [2],
            }) + '</div>'
          : notice('كل الأصناف اللي في الملف موجودة بالفعل — مفيش حاجة هتتضاف.', 'warn')) +
        (dupes.length
          ? '<div style="margin-top:10px">' + table(['الكود', 'الصنف', 'السبب'], dupeRows, {
              hideOnPhone: [0],
            }) + '</div>'
          : '');

      itemsImportBtn.disabled = fresh.length === 0;
    }

    if (itemsPreviewBtn) itemsPreviewBtn.addEventListener('click', previewItems);

    if (itemsFile) {
      itemsFile.addEventListener('change', () => {
        itemsPreviewBox.innerHTML = '';
        itemsImportBtn.disabled = true;
        pendingItems = [];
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
            notice('اتضاف ' + result.added_count + ' صنف، واتخطى ' + result.skipped_count + '.', 'ok') +
            '<div class="rows" style="margin-top:8px">' +
              line('أصناف جديدة', String(result.added_count)) +
              line('اتخطت', String(result.skipped_count)) +
            '</div>' +
            '<div class="card-foot" style="margin-top:10px">' +
              '<button class="btn small" type="button" data-go="items">شوف الأصناف</button>' +
            '</div>';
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

    // ---------- تصدير ----------
    view.querySelector('#exportButton').addEventListener('click', () => {
      const text = window.CremizaData.dump();
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cremiza-backup-' + today() + '.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('اتنزّلت النسخة الاحتياطية');
    });

    // ---------- استرجاع ----------
    const fileInput = view.querySelector('[name="file"]');
    const importError = view.querySelector('#importError');

    view.querySelector('#importButton').addEventListener('click', async () => {
      importError.innerHTML = '';
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        importError.innerHTML = notice('اختار ملف النسخة الأول.', 'bad');
        return;
      }
      try {
        const text = await file.text();
        window.CremizaData.load(text);
        toast('اترجعّت النسخة — بنفتح من جديد');
        setTimeout(() => location.reload(), 700);
      } catch (error) {
        importError.innerHTML = notice('مش اترجعت: ' + esc(error.message), 'bad');
      }
    });

    // ---------- مسح ----------
    view.querySelector('#resetButton').addEventListener('click', () => {
      const sure = window.confirm('متأكد؟ كل الأصناف والفواتير هتتمسح. نزّلت نسخة احتياطية؟');
      if (!sure) return;
      window.CremizaData.reset();
      location.reload();
    });
  },
};

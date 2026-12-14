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
        'تثبيت على الشاشة الرئيسية',
        '<div class="rows">' +
          line('آيفون', 'افتح اللينك في Safari ← زرار المشاركة ← «إضافة إلى الشاشة الرئيسية»') +
          line('أندرويد', 'افتح اللينك في Chrome ← القايمة (⋮) ← «إضافة إلى الشاشة الرئيسية»') +
        '</div>' +
        '<p class="muted" style="font-size:12.5px;margin-top:8px">' +
          'بعد أول فتحة والنت شغال، البرنامج بيفضل شغال أوفلاين من الأيقونة.</p>'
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

/*
  warehouse.js — المخزن: الكميات، والباتشات، والجرد.

  المخزن هنا كميات بس من غير فلوس (زي ما اتفقنا) — قيمة المخزن بالفلوس
  مكانها شاشة التقارير.

  الجرد تقرير مش حركة: بيسجّل الفرق بين كلام النظام وكلامك، ومش بيعدّل المخزن.
*/

window.Screens = window.Screens || {};

window.Screens.warehouse = {
  title: 'المخزن',

  async render(view) {
    const [stock, counts, locations, transfers, openBatches] = await Promise.all([
      API.get('/stock'),
      API.get('/stock-counts'),
      API.get('/locations'),
      API.get('/stock-transfers'),
      API.get('/stock/batches'),
    ]);

    // ---------- جدول المخزن ----------
    const rows = stock.map(item => ({
      click: item.code,
      cells: [
        '<span class="tag grey">' + esc(item.code) + '</span>',
        esc(item.name),
        '<strong>' + num(item.qty, 'qty') + '</strong> ' + esc(item.unit),
        item.open_batches,
        item.qty <= 0
          ? '<span class="tag bad">خلص</span>'
          : (item.needs_reorder ? '<span class="tag warn">محتاج طلب</span>' : '<span class="tag ok">تمام</span>'),
      ],
    }));

    const stockCard = card(
      'الكميات',
      table(['الكود', 'الصنف', 'الكمية', 'باتشات مفتوحة', 'الحالة'], rows, {
        empty: 'مفيش أصناف لسه — ابدأ من شاشة الأصناف',
        hideOnPhone: [3],
      }) +
      '<div id="batchesBox" style="margin-top:12px"></div>',
      'دوس على أي صنف تشوف باتشاته'
    );

    // ---------- الجرد ----------
    const countRows = stock.map(item => [
      '<span class="tag grey">' + esc(item.code) + '</span>',
      esc(item.name),
      num(item.qty, 'qty'),
      '<input type="number" step="0.001" min="0" data-item="' + esc(item.code) + '"' +
        ' value="' + item.qty + '" style="min-height:36px;font-size:13px">',
    ]);

    const countCard = card(
      'جرد بتاريخ',
      '<p class="muted" style="font-size:12.5px">اكتب الكمية اللي عدّيتها بنفسك. النظام بيسجّل الفرق، ومش بيعدّل المخزن.</p>' +
      '<form id="countForm">' +
        '<div class="form-grid">' +
          field('تاريخ الجرد', '<input type="date" name="date" value="' + today() + '">') +
          field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">') +
        '</div>' +
        '<div style="margin-top:12px">' +
          table(['الكود', 'الصنف', 'في النظام', 'المعدود'], countRows, { empty: 'مفيش أصناف' }) +
        '</div>' +
        '<div id="countError" style="margin-top:10px"></div>' +
        '<div class="card-foot">' +
          '<span class="muted" style="font-size:12px">الفرق = المعدود − الموجود في النظام</span>' +
          '<button type="submit" class="btn" id="countButton">حفظ الجرد</button>' +
        '</div>' +
      '</form>' +
      '<div id="countResult" style="margin-top:12px"></div>'
    );

    // ---------- آخر الجردات ----------
    const lastCounts = counts.slice(0, 3).map(count => {
      const lines = count.lines.map(lineRow => [
        esc(lineRow.item_name),
        num(lineRow.system_qty, 'qty'),
        num(lineRow.counted_qty, 'qty'),
        (lineRow.difference === 0
          ? '<span class="muted">0</span>'
          : signed(lineRow.difference, 'qty')),
      ]);
      return '<div style="margin-bottom:14px">' +
        '<div class="card-head"><h2 style="font-size:13.5px">جرد ' + esc(count.date) + '</h2>' +
        '<span class="hint">' + esc(count.note || '') + '</span></div>' +
        table(['الصنف', 'في النظام', 'المعدود', 'الفرق'], lines) +
        '</div>';
    }).join('');

    const historyCard = card(
      'آخر الجردات',
      lastCounts || '<div class="empty">مفيش جرد اتسجل لسه</div>'
    );

    // ---------- التحويل بين المخازن ----------
    const batchOptions = openBatches.map(batch => ({
      value: batch.batch_no,
      label: batch.batch_no + ' — ' + batch.item_name + ' — باقي ' + qty(batch.qty_remaining),
    }));
    const locationOptions = locations
      .filter(location => location.active)
      .map(location => ({ value: location.id, label: location.name }));

    const transferRows = transfers.slice(0, 10).map(transfer => [
      esc(transfer.date),
      '<span class="num" style="font-size:12px">' + esc(transfer.batch_no) + '</span>',
      esc(transfer.item_name),
      '<span class="num">' + qty(transfer.qty) + '</span>',
      esc(transfer.from_name) + ' ← ' + esc(transfer.to_name),
    ]);

    const transferCard = card(
      'تحويل بين المخازن',
      (locationOptions.length < 2
        ? notice('عندك مخزن واحد. لو فتحت مكان تاني (مخزن، فرع، عربية)، ضيفه هنا وحوّل بينهم.', 'warn')
        : '') +
      '<form id="transferForm">' +
        '<div class="form-grid">' +
          field('الباتش', '<select name="batch">' +
            options(batchOptions, '', 'اختار الباتش') + '</select>', 'wide') +
          field('إلى مخزن', '<select name="to_location">' + options(locationOptions) + '</select>') +
          field('الكمية', '<input type="number" name="qty" step="0.001" min="0">') +
          field('التاريخ', '<input type="date" name="date" value="' + today() + '">') +
          field('ملاحظة', '<input type="text" name="note" placeholder="اختياري">') +
        '</div>' +
        '<div class="card-foot">' +
          '<span class="muted" style="font-size:12px">التحويل مش بيغيّر الكمية ولا التكلفة</span>' +
          '<button type="submit" class="btn" id="transferButton">حوّل</button>' +
        '</div>' +
      '</form>' +
      '<form id="locationForm" style="margin-top:14px">' +
        '<div class="form-grid">' +
          field('مخزن جديد', '<input type="text" name="name" placeholder="اسم المكان">') +
        '</div>' +
        '<div class="card-foot">' +
          '<span class="muted" style="font-size:12px">' +
            locations.map(location => esc(location.name)).join(' · ') + '</span>' +
          '<button type="submit" class="btn small ghost">ضيف مكان</button>' +
        '</div>' +
      '</form>' +
      '<div style="margin-top:14px">' +
        table(['التاريخ', 'الباتش', 'الصنف', 'الكمية', 'من ← إلى'], transferRows, {
          empty: 'مفيش تحويلات لسه',
          hideOnPhone: [1],
        }) +
      '</div>',
      'بضاعة بتتنقل من مكان لمكان'
    );

    view.innerHTML = stockCard + transferCard + countCard + historyCard;

    // ---------- حفظ التحويل ----------
    const transferForm = view.querySelector('#transferForm');
    transferForm.addEventListener('submit', async event => {
      event.preventDefault();
      const button = view.querySelector('#transferButton');
      button.disabled = true;
      button.textContent = 'بيحوّل…';
      try {
        const done = await API.post('/stock-transfers', {
          date: transferForm.querySelector('[name="date"]').value,
          batch: transferForm.querySelector('[name="batch"]').value,
          to_location: Number(transferForm.querySelector('[name="to_location"]').value),
          qty: Number(transferForm.querySelector('[name="qty"]').value) || 0,
          note: transferForm.querySelector('[name="note"]').value,
        });
        toast('اتحوّل ' + done.number + ' — ' + done.to);
        await window.Screens.warehouse.render(view);
      } catch (error) {
        toast(error.message, 'bad');
        button.disabled = false;
        button.textContent = 'حوّل';
      }
    });

    // ---------- إضافة مخزن ----------
    const locationForm = view.querySelector('#locationForm');
    locationForm.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await API.post('/locations', { name: locationForm.querySelector('[name="name"]').value });
        toast('اتضاف المكان');
        await window.Screens.warehouse.render(view);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });

    // ---------- الباتشات ----------
    view.querySelectorAll('tr[data-click]').forEach(row => {
      row.addEventListener('click', async () => {
        const box = view.querySelector('#batchesBox');
        box.innerHTML = loading('بيجيب الباتشات…');
        try {
          const batches = await API.get('/stock/batches', { item: row.dataset.click });
          if (batches.length === 0) {
            box.innerHTML = notice('مفيش باتشات مفتوحة للصنف ده — يعني الكمية صفر.', 'warn');
            return;
          }
          const batchRows = batches.map(batch => [
            '<span class="num" style="font-size:12px">' + esc(batch.batch_no) + '</span>',
            esc(batch.date),
            num(batch.qty_in, 'qty'),
            '<strong>' + num(batch.qty_remaining, 'qty') + '</strong>',
          ]);
          box.innerHTML = card(
            'باتشات ' + row.dataset.click,
            table(['الباتش', 'تاريخ الشراء', 'دخل', 'الباقي'], batchRows),
            'الأقدم بيتصرف الأول'
          );
        } catch (error) {
          box.innerHTML = failed(error);
        }
      });
    });

    // ---------- حفظ الجرد ----------
    const form = view.querySelector('#countForm');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const errorBox = view.querySelector('#countError');
      errorBox.innerHTML = '';

      const lines = Array.from(form.querySelectorAll('input[data-item]'))
        .map(input => ({ item: input.dataset.item, counted_qty: Number(input.value) || 0 }));

      const button = view.querySelector('#countButton');
      button.disabled = true;
      button.textContent = 'بيحفظ…';

      try {
        const saved = await API.post('/stock-counts', {
          date: form.date.value,
          note: form.note.value,
          lines,
        });

        const resultRows = saved.lines.map(lineRow => [
          esc(lineRow.item_name),
          num(lineRow.system_qty, 'qty'),
          num(lineRow.counted_qty, 'qty'),
          (lineRow.difference === 0
            ? '<span class="tag ok">مطابق</span>'
            : signed(lineRow.difference, 'qty')),
        ]);

        view.querySelector('#countResult').innerHTML = card(
          'اتسجل جرد ' + saved.date,
          table(['الصنف', 'في النظام', 'المعدود', 'الفرق'], resultRows)
        );
        toast('اتسجل الجرد');
      } catch (error) {
        errorBox.innerHTML = notice('مش اتسجل: ' + esc(error.message), 'bad');
      } finally {
        button.disabled = false;
        button.textContent = 'حفظ الجرد';
      }
    });
  },
};

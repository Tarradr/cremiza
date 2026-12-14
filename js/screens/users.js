/*
  users.js — المستخدمون: قفل بكود + اسم اللي بيسجّل الحركة.

  الحقيقة اللي لازم تكون مكتوبة هنا ومفهومة:
  البرنامج ده كله على جهاز واحد، بمخزن بيانات واحد في المتصفح.
  يعني مفيش حسابات منفصلة ولا صلاحيات حقيقية زي الديسكتوب.
  اللي بنعمله هنا حاجتين صادقتين:
      1) كود بيمنع أي حد يفتح البرنامج من الجهاز ده (قفل، مش تشفير).
      2) اسم اللي بيسجّل الحركة بيتحفظ مع الفاتورة/التحصيل، فتعرَف مين عمل إيه.
*/

window.Screens = window.Screens || {};

window.Screens.users = {
  title: 'المستخدمون',

  async render(view) {
    const [state, sales, purchases, collections, expenses] = await Promise.all([
      API.get('/users/state'),
      API.get('/sales'),
      API.get('/purchases'),
      API.get('/collections'),
      API.get('/expenses'),
    ]);

    const nameOptions = state.names.map(name => ({ value: name, label: name }));

    // آخر الحركات: مين سجّل إيه
    const movements = [];
    for (const row of sales) movements.push({ date: row.date, doc: row.number, kind: 'فاتورة بيع', by: row.created_by });
    for (const row of purchases) movements.push({ date: row.date, doc: row.number, kind: 'فاتورة شراء', by: row.created_by });
    for (const row of collections) movements.push({ date: row.date, doc: '—', kind: 'تحصيل', by: row.created_by });
    for (const row of expenses) movements.push({ date: row.date, doc: '—', kind: 'مصروف', by: row.created_by });
    movements.sort((a, b) => (a.date === b.date ? 0 : (a.date < b.date ? 1 : -1)));

    const movementRows = movements.slice(0, 12).map(row => [
      esc(row.date),
      esc(row.kind),
      '<span class="num">' + esc(row.doc) + '</span>',
      row.by ? esc(row.by) : '<span class="muted">من غير اسم</span>',
    ]);

    view.innerHTML =
      card(
        'المستخدم الحالي',
        '<p class="muted" style="font-size:12.5px">الاسم ده بيتحفظ مع كل حركة بتسجلها من الجهاز ده. ' +
          'مش حساب ولا باسورد — مجرد توقيع على الحركة.</p>' +
        '<div class="form-grid">' +
          field('الاسم', '<select name="current">' + options(nameOptions, state.current, 'من غير اسم') + '</select>') +
        '</div>' +
        '<div class="card-foot">' +
          '<span class="muted" style="font-size:12px">الحركة اللي بتتحفظ دلوقتي بتاخد الاسم ده</span>' +
          '<button class="btn" id="saveCurrent" type="button">خلّيه هو</button>' +
        '</div>'
      ) +
      card(
        'أسماء المستخدمين',
        '<form id="nameForm">' +
          '<div class="form-grid">' +
            field('اسم جديد', '<input type="text" name="name" placeholder="اسم اللي بيشتغل على النظام">') +
          '</div>' +
          '<div class="card-foot">' +
            '<button type="submit" class="btn small" id="addName">ضيف الاسم</button>' +
          '</div>' +
        '</form>' +
        table(['الاسم', ''], state.names.map(name => [
          esc(name),
          '<button class="btn small ghost" data-remove="' + esc(name) + '">امسحه</button>',
        ]), { empty: 'مفيش أسماء لسه' })
      ) +
      card(
        'قفل البرنامج بكود',
        (state.pin_set
          ? notice('القفل شغال. أي حد يفتح البرنامج على الجهاز ده لازم يكتب الكود.', 'ok')
          : notice('مفيش قفل دلوقتي. أي حد يفتح اللينك على الجهاز ده يشوف كل حاجة.', 'warn')) +
        '<form id="pinForm" style="margin-top:12px">' +
          '<div class="form-grid">' +
            field(state.pin_set ? 'الكود الجديد' : 'الكود',
              '<input type="password" inputmode="numeric" name="pin" placeholder="4 أرقام أو أكتر">') +
          '</div>' +
          '<div class="card-foot">' +
            (state.pin_set
              ? '<button class="btn small ghost" type="button" id="clearPin">شيل القفل</button>'
              : '<span class="muted" style="font-size:12px">خليه فاضي لو مش عايز قفل</span>') +
            '<button type="submit" class="btn" id="savePin">' +
              (state.pin_set ? 'غيّر الكود' : 'ظبّط الكود') + '</button>' +
          '</div>' +
        '</form>' +
        '<div class="muted" style="font-size:12px;margin-top:10px">' +
          'بصراحة: القفل بيمنع اللي بيمسك الموبايل من غير ما يعرف الكود. ' +
          'البيانات نفسها مش مشفّرة، وأي حد بيعرف يفتح أدوات المتصفح يقدر يتخطاه. ' +
          'الحماية الحقيقية إن الجهاز يبقى معاك.' +
        '</div>'
      ) +
      card(
        'آخر الحركات — مين سجّل إيه',
        table(['التاريخ', 'النوع', 'المستند', 'الاسم'], movementRows, {
          empty: 'مفيش حركات لسه',
          hideOnPhone: [2],
        })
      );

    // ---------- المستخدم الحالي ----------
    view.querySelector('#saveCurrent').addEventListener('click', async () => {
      try {
        await API.post('/users/current', { name: view.querySelector('[name="current"]').value });
        toast('اتحفظ المستخدم الحالي');
        await window.Screens.users.render(view);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });

    // ---------- إضافة اسم ----------
    const nameForm = view.querySelector('#nameForm');
    nameForm.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await API.post('/users/add', { name: nameForm.querySelector('[name="name"]').value.trim() });
        toast('اتضاف الاسم');
        await window.Screens.users.render(view);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });

    view.querySelectorAll('[data-remove]').forEach(button => {
      button.addEventListener('click', async () => {
        try {
          await API.post('/users/remove', { name: button.dataset.remove });
          await window.Screens.users.render(view);
        } catch (error) {
          toast(error.message, 'bad');
        }
      });
    });

    // ---------- الكود ----------
    const pinForm = view.querySelector('#pinForm');
    pinForm.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await API.post('/users/pin', { pin: pinForm.querySelector('[name="pin"]').value.trim() });
        toast('اتظبط الكود — هيتطلب في الفتحة الجاية');
        await window.Screens.users.render(view);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });

    const clearButton = view.querySelector('#clearPin');
    if (clearButton) {
      clearButton.addEventListener('click', async () => {
        const pin = window.prompt('اكتب الكود الحالي عشان تشيل القفل');
        if (pin === null) return;
        try {
          await API.post('/users/pin/clear', { pin: pin.trim() });
          toast('اتشال القفل');
          await window.Screens.users.render(view);
        } catch (error) {
          toast(error.message, 'bad');
        }
      });
    }
  },
};

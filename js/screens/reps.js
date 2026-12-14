/*
  reps.js — المندوبين.

  المندوب ليه كود ثابت (R-01)، والفاتورة بتتسجل باسمه من شاشة فاتورة بيع.
  تقرير «المندوبين» في شاشة التقارير بيحسب مبيعات وربح كل واحد منهم.
*/

window.Screens = window.Screens || {};

window.Screens.reps = {
  title: 'المندوبين',

  async render(view) {
    const reps = await API.get('/reps');

    const rows = reps.map(rep => [
      '<span class="tag grey">' + esc(rep.code) + '</span>',
      esc(rep.name),
      rep.phone ? '<span class="num">' + esc(rep.phone) + '</span>' : '<span class="muted">—</span>',
      rep.active
        ? '<span class="tag ok">شغال</span>'
        : '<span class="tag grey">موقوف</span>',
      '<button class="btn small ghost" data-toggle="' + esc(rep.code) + '">' +
        (rep.active ? 'وقّفه' : 'رجّعه') + '</button>',
    ]);

    view.innerHTML =
      card(
        'مندوب جديد',
        '<form id="repForm">' +
          '<div class="form-grid">' +
            field('الاسم', '<input type="text" name="name" placeholder="اسم المندوب">') +
            field('التليفون', '<input type="text" name="phone" placeholder="اختياري">') +
            field('الكود', '<input type="text" name="code" placeholder="سيبه فاضي = R-01 أوتوماتيك">') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12px">الكود مش بيتغير بعد كده</span>' +
            '<button type="submit" class="btn" id="saveRep">ضيف المندوب</button>' +
          '</div>' +
        '</form>'
      ) +
      card(
        'المندوبين',
        table(['الكود', 'الاسم', 'التليفون', 'الحالة', ''], rows, {
          empty: 'مفيش مندوبين لسه — ضيف الأول من فوق',
          hideOnPhone: [2],
        }),
        reps.length + ' مندوب'
      ) +
      card(
        'إسناد الفواتير',
        '<div class="rows">' +
          line('من شاشة فاتورة بيع', 'اختار المندوب من قايمة «المندوب» قبل ما تحفظ') +
          line('التقرير', 'التقارير ← المندوبين: مبيعات وربح كل مندوب') +
        '</div>'
      );

    const form = view.querySelector('#repForm');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = view.querySelector('#saveRep');
      button.disabled = true;
      button.textContent = 'بيحفظ…';
      try {
        const saved = await API.post('/reps', {
          name: form.querySelector('[name="name"]').value.trim(),
          phone: form.querySelector('[name="phone"]').value.trim() || null,
          code: form.querySelector('[name="code"]').value.trim() || null,
        });
        toast('اتضاف المندوب ' + saved.code + ' — ' + saved.name);
        await window.Screens.reps.render(view);
      } catch (error) {
        toast(error.message, 'bad');
        button.disabled = false;
        button.textContent = 'ضيف المندوب';
      }
    });

    view.querySelectorAll('[data-toggle]').forEach(button => {
      button.addEventListener('click', async () => {
        try {
          const rep = await API.post('/reps/toggle', { code: button.dataset.toggle });
          toast(rep.active ? 'المندوب رجع شغال' : 'المندوب اتوقف');
          await window.Screens.reps.render(view);
        } catch (error) {
          toast(error.message, 'bad');
        }
      });
    });
  },
};

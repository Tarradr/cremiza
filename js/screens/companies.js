/*
  companies.js — الشركات.

  كل شركة ليها مخزن بيانات منفصل تمامًا جوه نفس المتصفح:
  أصنافها وعملاؤها وفواتيرها وفلوسها لوحدها، والتبديل بينهم بيغيّر كل الأرقام.

  الحقيقة اللي لازم تكون واضحة: العزل ده جوه الجهاز الواحد بس.
  مفيش مشاركة بين الأجهزة، ومفيش مستخدمين مختلفين بيشوفوا شركات مختلفة.
  ولو مسحت بيانات المتصفح، الشركات كلها بتروح معاها — عشان كده النسخة الاحتياطية مهمة.
*/

window.Screens = window.Screens || {};

window.Screens.companies = {
  title: 'الشركات',

  async render(view) {
    const data = await API.get('/companies');

    const rows = data.companies.map(company => [
      '<span class="tag grey">' + esc(company.id) + '</span>',
      esc(company.name),
      esc(company.currency),
      company.id === data.active
        ? '<span class="tag ok">مفتوحة دلوقتي</span>'
        : '<button class="btn small ghost" data-switch="' + esc(company.id) + '">افتحها</button>',
    ]);

    view.innerHTML =
      card(
        'الشركات على الجهاز',
        table(['الكود', 'الاسم', 'العملة', ''], rows, {
          empty: 'مفيش شركات',
          hideOnPhone: [0, 2],
        }),
        data.companies.length + ' شركة'
      ) +
      card(
        'شركة جديدة',
        '<p class="muted" style="font-size:12.5px">هتفتح ببيانات فاضية لوحدها — مفيش حاجة بتتنقل من الشركة اللي مفتوحة دلوقتي.</p>' +
        '<form id="companyForm">' +
          '<div class="form-grid">' +
            field('اسم الشركة', '<input type="text" name="name" placeholder="اسم الشركة">') +
            field('العملة', '<input type="text" name="currency" value="ج.م">') +
          '</div>' +
          '<div class="card-foot">' +
            '<button type="submit" class="btn" id="createCompany">اعملها وافتحها</button>' +
          '</div>' +
        '</form>'
      ) +
      card(
        'اسم الشركة المفتوحة',
        '<form id="renameForm">' +
          '<div class="form-grid">' +
            field('الاسم', '<input type="text" name="name" value="' +
              esc((data.companies.find(c => c.id === data.active) || {}).name || '') + '">') +
            field('العملة', '<input type="text" name="currency" value="' +
              esc((data.companies.find(c => c.id === data.active) || {}).currency || 'ج.م') + '">') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12px">الاسم ده هو اللي بيطلع على الفاتورة</span>' +
            '<button type="submit" class="btn small" id="renameCompany">حفظ</button>' +
          '</div>' +
        '</form>'
      ) +
      card(
        'بصراحة',
        '<div class="rows">' +
          line('العزل', 'كل شركة ليها مخزن بيانات لوحدها في المتصفح — الأرقام مبتختلطش') +
          line('بين الأجهزة', 'مفيش مزامنة: الموبايل واللابتوب كل واحد ببياناته') +
          line('النسخة الاحتياطية', 'النسخة بتطلع للشركة المفتوحة بس — نزّل نسخة لكل شركة') +
        '</div>'
      );

    view.querySelectorAll('[data-switch]').forEach(button => {
      button.addEventListener('click', async () => {
        try {
          await API.post('/companies/switch', { id: button.dataset.switch });
          toast('بنفتح الشركة…');
          setTimeout(() => location.reload(), 400);
        } catch (error) {
          toast(error.message, 'bad');
        }
      });
    });

    const form = view.querySelector('#companyForm');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = view.querySelector('#createCompany');
      button.disabled = true;
      button.textContent = 'بيعملها…';
      try {
        const created = await API.post('/companies', {
          name: form.querySelector('[name="name"]').value.trim(),
          currency: form.querySelector('[name="currency"]').value.trim() || 'ج.م',
        });
        toast('اتعملت ' + created.company.name + ' — بنفتحها');
        setTimeout(() => location.reload(), 500);
      } catch (error) {
        toast(error.message, 'bad');
        button.disabled = false;
        button.textContent = 'اعملها وافتحها';
      }
    });

    const renameForm = view.querySelector('#renameForm');
    renameForm.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await API.post('/companies/update', {
          id: data.active,
          name: renameForm.querySelector('[name="name"]').value.trim(),
          currency: renameForm.querySelector('[name="currency"]').value.trim(),
        });
        toast('اتحفظ الاسم');
        setTimeout(() => location.reload(), 400);
      } catch (error) {
        toast(error.message, 'bad');
      }
    });
  },
};

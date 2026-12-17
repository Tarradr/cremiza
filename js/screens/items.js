/*
  items.js — الأصناف: الكود والاسم والوحدة وحد الطلب.

  الكود مش بيتغير بعد ما بيتعمل، لأن الفواتير بتتسجل بالكود.
  اللي بيتغير هو الاسم والوحدة وسعر البيع المقترح وحد الطلب.

  سعر البيع اللي هنا «مقترح» بس — السعر الحقيقي بيتكتب في كل فاتورة،
  لأن أسعارك بتتحرك يوم بيوم.
*/

window.Screens = window.Screens || {};

// قايمة منسدلة بسيطة
function select(name, options, value, emptyLabel) {
  return '<select name="' + name + '">' + options.map(option =>
    '<option value="' + esc(option) + '"' + (option === value ? ' selected' : '') + '>' +
    esc(option || emptyLabel || '—') + '</option>').join('') + '</select>';
}

window.Screens.items = {
  title: 'الأصناف',

  async render(view) {
    let items = await API.get('/items');
    let editingCode = null;

    // الوحدات بتيجي من /units — يعني من إعدادات الشركة نفسها
    const unitData = await API.get('/units').catch(() => ({ names: ['كجم'] }));
    const units = unitData.names || ['كجم'];

    function formHtml() {
      return card(editingCode ? 'تعديل صنف — ' + editingCode : 'صنف جديد',
        '<form id="itemForm" autocomplete="off">' +
          '<div class="form-grid">' +
            field('الكود', '<input type="text" name="code" placeholder="CH-01" ' +
              (editingCode ? 'value="' + esc(editingCode) + '" disabled' : '') + '>') +
            field('الاسم', '<input type="text" name="name" required>') +
            field('وحدة المخزن', select('unit', units, 'كجم')) +
            field('وحدة كبيرة (اختياري)', select('pack_unit', [''].concat(units), '', 'مفيش')) +
            field('كام وحدة فيها', '<input type="number" step="0.001" min="1" name="pack_factor" value="1">') +
            field('سعر بيع مقترح', '<input type="number" step="0.01" min="0" name="sale_price" placeholder="اختياري">') +
            field('حد الطلب', '<input type="number" step="0.001" min="0" name="reorder_level" value="0">') +
            field('', '<button type="submit" class="btn block" id="saveItem">' +
              (editingCode ? 'حفظ التعديل' : 'ضيف الصنف') + '</button>') +
          '</div>' +
          (editingCode
            ? '<div class="card-foot"><span class="muted" style="font-size:12.5px">الكود مش بيتغير</span>' +
              '<button type="button" class="btn small ghost" id="cancelEdit">إلغاء</button></div>'
            : '') +
        '</form>'
      );
    }

    function tableHtml() {
      const rows = items.map(item => ({
        cells: [
          '<span class="tag grey">' + esc(item.code) + '</span>',
          esc(item.name),
          esc(item.unit) + (item.pack_unit
            ? ' <span class="muted" style="font-size:11.5px">(1 ' + esc(item.pack_unit) +
              ' = ' + num(item.pack_factor, 'qty') + ')</span>'
            : ''),
          item.sale_price ? num(item.sale_price) : '<span class="muted">—</span>',
          num(item.reorder_level, 'qty'),
          '<button class="btn small ghost" data-edit="' + esc(item.code) + '">تعديل</button>' +
          '<button class="btn small ghost" data-quote="' + esc(item.code) + '">عرض سعر</button>',
        ],
      }));

      return card(
        'الأصناف',
        table(['الكود', 'الاسم', 'الوحدة', 'سعر مقترح', 'حد الطلب', ''], rows, {
          empty: 'مفيش أصناف لسه — ضيف أول صنف من الفورم فوق',
        }),
        items.length + ' صنف'
      );
    }

    function paint() {
      view.innerHTML = formHtml() + tableHtml();

      // لو بنعدّل صنف، بنحط بياناته في الفورم
      if (editingCode) {
        const item = items.find(i => i.code === editingCode);
        if (item) {
          const form = view.querySelector('#itemForm');
          form.querySelector('[name="name"]').value = item.name;
          form.querySelector('[name="unit"]').value = item.unit;
          form.querySelector('[name="pack_unit"]').value = item.pack_unit || '';
          form.querySelector('[name="pack_factor"]').value = item.pack_factor || 1;
          form.querySelector('[name="sale_price"]').value = item.sale_price || '';
          form.querySelector('[name="reorder_level"]').value = item.reorder_level || 0;
        }
        view.querySelector('#cancelEdit').addEventListener('click', () => {
          editingCode = null;
          paint();
        });
      }

      // أزرار التعديل
      view.querySelectorAll('[data-edit]').forEach(button => {
        button.addEventListener('click', () => {
          editingCode = button.dataset.edit;
          paint();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });

      // تسجيل عرض سعر مورد للصنف ده
      view.querySelectorAll('[data-quote]').forEach(button => {
        button.addEventListener('click', () => {
          try {
            window.localStorage.setItem('cremiza_prefill_quote',
              JSON.stringify({ item: button.dataset.quote }));
          } catch (error) {}
          go('quotes');
        });
      });

      // الحفظ
      const form = view.querySelector('#itemForm');
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = view.querySelector('#saveItem');
        button.disabled = true;
        button.textContent = 'بيحفظ…';

        const body = {
          code: editingCode || form.querySelector('[name="code"]').value.trim().toUpperCase(),
          name: form.querySelector('[name="name"]').value.trim(),
          unit: form.querySelector('[name="unit"]').value.trim() || 'كجم',
          pack_unit: form.querySelector('[name="pack_unit"]').value.trim() || null,
          pack_factor: Number(form.querySelector('[name="pack_factor"]').value) || 1,
          sale_price: Number(form.querySelector('[name="sale_price"]').value) || null,
          reorder_level: Number(form.querySelector('[name="reorder_level"]').value) || 0,
        };

        try {
          if (editingCode) {
            await API.post('/items/update', body);
            toast('اتعدّل الصنف ' + editingCode);
          } else {
            await API.post('/items', body);
            toast('اتضاف الصنف ' + body.code);
          }
          items = await API.get('/items');
          editingCode = null;
          paint();
        } catch (error) {
          toast(error.message, 'bad');
          button.disabled = false;
          button.textContent = editingCode ? 'حفظ التعديل' : 'ضيف الصنف';
        }
      });
    }

    paint();
  },
};

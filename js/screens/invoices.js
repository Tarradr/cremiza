/*
  invoices.js — دفاتر الفواتير: بيع وشراء، وتفاصيل أي فاتورة.

  الفواتير هنا للقراءة بس. الفاتورة بتتكتب من شاشة «فاتورة بيع» أو «فاتورة شراء»،
  وبعد ما تتحفظ مش بتتعدّل — عشان الأرقام تفضل مطابقة للورق اللي مع العميل.
*/

window.Screens = window.Screens || {};

window.Screens.invoices = {
  title: 'الفواتير',

  async render(view) {
    const state = { kind: 'sales', from: '', to: '' };

    view.innerHTML =
      '<div class="tabs" id="invoiceTabs">' +
        '<button data-kind="sales" class="active">فواتير البيع</button>' +
        '<button data-kind="purchases">فواتير الشراء</button>' +
      '</div>' +
      card('دور على فاتورة',
        '<form id="filterForm" class="form-grid">' +
          field('من تاريخ', '<input type="date" name="start">') +
          field('إلى تاريخ', '<input type="date" name="end">') +
        '</form>' +
        '<div id="listBox" style="margin-top:12px"></div>',
        'سيب التواريخ فاضية تشوف الكل'
      ) +
      '<div id="detailBox"></div>';

    const listBox = view.querySelector('#listBox');
    const detailBox = view.querySelector('#detailBox');
    const filterForm = view.querySelector('#filterForm');

    // ---------- تحميل القايمة ----------
    async function loadList() {
      listBox.innerHTML = loading();
      detailBox.innerHTML = '';

      try {
        const rows = await API.get('/' + state.kind, { start: state.from, end: state.to });

        if (state.kind === 'sales') {
          const cells = rows.slice().reverse().map(sale => ({
            click: 'sales:' + sale.id,
            cells: [
              '<span class="tag grey">' + esc(sale.number) + '</span>' +
                '<span class="line-hint">' + esc(sale.date) + '</span>',
              esc(sale.customer_name),
              num(sale.total),
              (sale.total - sale.paid_amount > 0.009
                ? '<span class="num neg">' + money(sale.total - sale.paid_amount) + '</span>'
                : '<span class="tag ok">مسددة</span>'),
            ],
          }));

          const total = rows.reduce((sum, row) => sum + row.total, 0);
          const due = rows.reduce((sum, row) => sum + Math.max(row.total - row.paid_amount, 0), 0);

          listBox.innerHTML = table(
            ['الفاتورة', 'العميل', 'الإجمالي', 'الباقي'],
            cells,
            {
              empty: 'مفيش فواتير بيع في الفترة دي',
              foot: ['المجموع', '', money(total), money(due)],
            }
          );
        } else {
          const cells = rows.slice().reverse().map(purchase => ({
            click: 'purchases:' + purchase.id,
            cells: [
              '<span class="tag grey">' + esc(purchase.number) + '</span>' +
                '<span class="line-hint">' + esc(purchase.date) + '</span>',
              esc(purchase.supplier_name),
              num(purchase.total),
              (purchase.total - purchase.paid_amount > 0.009
                ? '<span class="num neg">' + money(purchase.total - purchase.paid_amount) + '</span>'
                : '<span class="tag ok">مسددة</span>'),
            ],
          }));

          const total = rows.reduce((sum, row) => sum + row.total, 0);
          const due = rows.reduce((sum, row) => sum + Math.max(row.total - row.paid_amount, 0), 0);

          listBox.innerHTML = table(
            ['الفاتورة', 'المورد', 'الإجمالي', 'الباقي'],
            cells,
            {
              empty: 'مفيش فواتير شراء في الفترة دي',
              foot: ['المجموع', '', money(total), money(due)],
            }
          );
        }

        // الضغط على أي فاتورة يفتح تفاصيلها
        listBox.querySelectorAll('tr[data-click]').forEach(row => {
          row.addEventListener('click', () => {
            const [kind, id] = row.dataset.click.split(':');
            openDetail(kind, id);
          });
        });
      } catch (error) {
        listBox.innerHTML = failed(error);
      }
    }

    // ---------- تفاصيل فاتورة ----------
    async function openDetail(kind, id) {
      detailBox.innerHTML = loading('بيجيب الفاتورة…');
      try {
        const data = await API.get('/' + kind + '/get', { id });

        let html;
        if (kind === 'sales') {
          const rows = data.lines.map(line => [
            '<span class="tag grey">' + esc(line.item_code) + '</span>',
            esc(line.item_name),
            num(line.qty, 'qty'),
            num(line.unit_price),
            num(line.qty * line.unit_price),
          ]);
          html = card(
            'فاتورة بيع ' + data.number,
            table(['الكود', 'الصنف', 'الكمية', 'السعر', 'الإجمالي'], rows) +
            '<div class="rows narrow" style="margin-top:10px">' +
              line('خصم', num(data.discount)) +
              line('نقل', num(data.shipping)) +
              line('الإجمالي', num(data.total)) +
              line('المدفوع', num(data.paid_amount)) +
              line('الباقي', num(data.remaining)) +
              line('تكلفة البضاعة (FIFO)', num(data.total_cost)) +
              line('الربح', num(data.profit), 'total') +
            '</div>' +
            '<div class="card-foot">' +
              '<span class="muted" style="font-size:12.5px">الورق فيه اللي على العميل بس</span>' +
              '<button class="btn small" data-print="sales/' + data.id + '">اطبع الفاتورة</button>' +
            '</div>',
            data.date + ' — ' + data.customer_name
          );
        } else {
          const rows = data.lines.map(line => [
            '<span class="tag grey">' + esc(line.item_code) + '</span>',
            esc(line.item_name) +
              '<span class="line-hint num">' + esc(line.batch_no) + '</span>',
            num(line.qty, 'qty'),
            num(line.unit_price),
            '<strong>' + num(line.unit_cost) + '</strong>',
          ]);
          html = card(
            'فاتورة شراء ' + data.number,
            table(['الكود', 'الصنف', 'الكمية', 'سعر الكيلو', 'التكلفة النهائية'], rows) +
            '<div class="rows narrow" style="margin-top:10px">' +
              line('نقل', num(data.shipping)) +
              line('تغليف', num(data.packaging)) +
              line('مصاريف تانية', num(data.other_costs)) +
              line('الإجمالي', num(data.total)) +
              line('المدفوع', num(data.paid_amount)) +
              line('الباقي للمورد', num(data.remaining), 'total') +
            '</div>' +
            '<div class="card-foot">' +
              '<span class="muted" style="font-size:12.5px">للمورد</span>' +
              '<button class="btn small" data-print="purchases/' + data.id + '">اطبع الفاتورة</button>' +
            '</div>',
            data.date + ' — ' + data.supplier_name
          );
        }

        detailBox.innerHTML = html;
        detailBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (error) {
        detailBox.innerHTML = failed(error);
      }
    }

    // ---------- التبويبات والفلتر ----------
    view.querySelectorAll('#invoiceTabs button').forEach(button => {
      button.addEventListener('click', () => {
        view.querySelectorAll('#invoiceTabs button').forEach(b => b.classList.remove('active'));
        button.classList.add('active');
        state.kind = button.dataset.kind;
        loadList();
      });
    });

    filterForm.addEventListener('submit', event => {
      event.preventDefault();
      state.from = filterForm.querySelector('[name="start"]').value;
      state.to = filterForm.querySelector('[name="end"]').value;
      loadList();
    });

    ['start', 'end'].forEach(name => {
      filterForm.querySelector('[name="' + name + '"]').addEventListener('change', () => {
        state.from = filterForm.querySelector('[name="start"]').value;
        state.to = filterForm.querySelector('[name="end"]').value;
        loadList();
      });
    });

    await loadList();
  },
};

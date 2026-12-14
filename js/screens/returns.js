/*
  returns.js — المرتجعات والتالف.

  أربع تبويبات:
      مرتجع بيع    : العميل رجّع بضاعة → بترجع للمخزن بنفس التكلفة، ورصيده بيقل
      مرتجع شراء   : رجّعت بضاعة للمورد → بتطلع من المخزن، ورصيده بيقل
      تالف/هالك    : بضاعة اتلفت → بتطلع من الباتش بتكلفتها، ومفيش فلوس بتتحرك
      الحركات      : آخر المرتجعات والهالك

  المبلغ اللي بيترد كاش (أو بيرجع من المورد) بيتسجل في الخزنة على طول،
  وبيظهر في «التحصيل والفلوس» زي أي حركة تانية.
*/

window.Screens = window.Screens || {};

const DAMAGE_REASONS = ['تلف', 'انتهاء صلاحية', 'كسر', 'فرق جرد', 'تاني'];

window.Screens.returns = {
  title: 'المرتجعات والتالف',

  async render(view) {
    const state = { tab: window.Screens.returns.lastTab || 'sale' };

    view.innerHTML =
      '<div class="tabs" id="returnTabs">' +
        '<button data-tab="sale">مرتجع بيع</button>' +
        '<button data-tab="purchase">مرتجع شراء</button>' +
        '<button data-tab="damage">تالف / هالك</button>' +
        '<button data-tab="log">الحركات</button>' +
      '</div>' +
      '<div id="returnBox"></div>';

    const box = view.querySelector('#returnBox');

    // ---------- مرتجع بيع ----------
    async function saleTab() {
      const sales = await API.get('/sales');
      if (!sales.length) {
        return card('مرتجع بيع', notice('مفيش فواتير بيع لسه.', 'warn'));
      }

      const invoiceOptions = sales.slice().reverse().map(sale => ({
        value: sale.id,
        label: sale.number + ' — ' + sale.customer_name + ' — ' + money(sale.total),
      }));

      box.innerHTML = card('مرتجع بيع',
        '<div class="form-grid">' +
          field('الفاتورة', '<select id="salePick">' + options(invoiceOptions) + '</select>', 'wide') +
        '</div>' +
        '<div id="saleLines" style="margin-top:12px"></div>',
        'اختار الفاتورة اللي العميل بيرجع منها'
      );

      const pick = view.querySelector('#salePick');
      const linesBox = view.querySelector('#saleLines');

      async function loadLines() {
        linesBox.innerHTML = loading();
        const sale = await API.get('/sales/returnable', { id: pick.value });
        const open = sale.lines.filter(line => line.returnable_qty > 0.0009);

        if (!open.length) {
          linesBox.innerHTML = notice('كل بنود الفاتورة دي اترجعت خلاص.', 'warn');
          return;
        }

        const rows = open.map(line =>
          '<tr data-line="' + line.id + '">' +
            '<td>' + esc(line.item_code) + '</td>' +
            '<td>' + esc(line.item_name) + '</td>' +
            '<td class="hide-sm"><span class="num">' + qty(line.qty) + '</span></td>' +
            '<td class="hide-sm"><span class="num">' + qty(line.returned_qty) + '</span></td>' +
            '<td><span class="num">' + money(line.unit_price) + '</span></td>' +
            '<td><input type="number" class="ret-qty" step="0.001" min="0" max="' +
              line.returnable_qty + '" placeholder="0" style="width:76px"></td>' +
          '</tr>').join('');

        linesBox.innerHTML =
          '<div class="table-wrap"><table class="table"><thead><tr>' +
            '<th>الكود</th><th>الصنف</th>' +
            '<th class="hide-sm">الكمية</th><th class="hide-sm">رجع قبل كده</th>' +
            '<th>السعر</th><th>بيرجع كام</th>' +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
          '<div class="form-grid" style="margin-top:12px">' +
            field('تاريخ المرتجع', '<input type="date" id="retDate" value="' + today() + '">') +
            field('كاش اترد للعميل', '<input type="number" id="retRefund" step="0.01" min="0" value="0">') +
            field('طريقة الدفع', '<select id="retMethod">' + options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظة', '<input type="text" id="retNote" placeholder="اختياري">') +
          '</div>' +
          '<div class="rows narrow" style="margin-top:12px">' +
            line('قيمة المرتجع', '<span id="retTotal">0.00</span>', 'total') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">البضاعة بترجع للمخزن بنفس تكلفتها</span>' +
            '<button class="btn" id="retSave">احفظ المرتجع</button>' +
          '</div>';

        // الإجمالي بيتحسب وانت بتكتب
        const totalBox = view.querySelector('#retTotal');
        const qtyInputs = () => Array.from(view.querySelectorAll('.ret-qty'));

        const recalc = () => {
          let total = 0;
          qtyInputs().forEach(input => {
            const row = input.closest('tr');
            const price = open.find(l => String(l.id) === row.dataset.line).unit_price;
            total += (Number(input.value) || 0) * Number(price);
          });
          totalBox.textContent = money(total);
          return total;
        };

        qtyInputs().forEach(input => input.addEventListener('input', recalc));

        view.querySelector('#retSave').addEventListener('click', async event => {
          const button = event.currentTarget;
          const lines = [];
          let bad = false;
          qtyInputs().forEach(input => {
            const row = input.closest('tr');
            const value = Number(input.value) || 0;
            const line = open.find(l => String(l.id) === row.dataset.line);
            if (value > line.returnable_qty + 0.0009) bad = true;
            if (value > 0) lines.push({ sale_line_id: Number(row.dataset.line), qty: value });
          });

          if (bad) { toast('فيه كمية أكبر من المتبقي في الفاتورة', 'bad'); return; }
          if (!lines.length) { toast('اكتب كمية في بند واحد على الأقل', 'bad'); return; }

          button.disabled = true;
          button.textContent = 'بيحفظ…';
          try {
            const doc = await API.post('/sale-returns', {
              date: view.querySelector('#retDate').value,
              sale_id: Number(pick.value),
              lines,
              refund_amount: Number(view.querySelector('#retRefund').value) || 0,
              method: view.querySelector('#retMethod').value,
              notes: view.querySelector('#retNote').value,
            });
            toast('اتحفظ المرتجع ' + doc.number);
            await window.Screens.returns.render(view);
          } catch (error) {
            toast(error.message, 'bad');
            button.disabled = false;
            button.textContent = 'احفظ المرتجع';
          }
        });

        recalc();
      }

      pick.addEventListener('change', loadLines);
      await loadLines();
    }

    // ---------- مرتجع شراء ----------
    async function purchaseTab() {
      const purchases = await API.get('/purchases');
      if (!purchases.length) {
        return card('مرتجع شراء', notice('مفيش فواتير شراء لسه.', 'warn'));
      }

      const invoiceOptions = purchases.slice().reverse().map(purchase => ({
        value: purchase.id,
        label: purchase.number + ' — ' + purchase.supplier_name + ' — ' + money(purchase.total),
      }));

      box.innerHTML = card('مرتجع شراء',
        '<div class="form-grid">' +
          field('فاتورة الشراء', '<select id="purchasePick">' + options(invoiceOptions) + '</select>', 'wide') +
        '</div>' +
        '<div id="purchaseLines" style="margin-top:12px"></div>',
        'بضاعة هترجع للمورد'
      );

      const pick = view.querySelector('#purchasePick');
      const linesBox = view.querySelector('#purchaseLines');

      async function loadLines() {
        linesBox.innerHTML = loading();
        const purchase = await API.get('/purchases/returnable', { id: pick.value });
        const open = purchase.lines.filter(line => line.max_qty > 0.0009);

        if (!open.length) {
          linesBox.innerHTML = notice('مفيش كمية ممكن ترجع من الفاتورة دي.', 'warn');
          return;
        }

        const rows = open.map(line =>
          '<tr data-line="' + line.id + '">' +
            '<td>' + esc(line.item_code) + '</td>' +
            '<td>' + esc(line.item_name) + '</td>' +
            '<td class="hide-sm"><span class="num">' + qty(line.qty) + '</span></td>' +
            '<td class="hide-sm"><span class="num">' + qty(line.qty_remaining) + '</span></td>' +
            '<td><span class="num">' + money(line.unit_price) + '</span></td>' +
            '<td><input type="number" class="ret-qty" step="0.001" min="0" max="' +
              line.max_qty + '" placeholder="0" style="width:76px"></td>' +
          '</tr>').join('');

        linesBox.innerHTML =
          '<div class="table-wrap"><table class="table"><thead><tr>' +
            '<th>الكود</th><th>الصنف</th>' +
            '<th class="hide-sm">الكمية</th><th class="hide-sm">الباقي في الباتش</th>' +
            '<th>السعر</th><th>بيرجع كام</th>' +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
          '<div class="form-grid" style="margin-top:12px">' +
            field('تاريخ المرتجع', '<input type="date" id="retDate" value="' + today() + '">') +
            field('كاش رجع من المورد', '<input type="number" id="retReceived" step="0.01" min="0" value="0">') +
            field('طريقة الدفع', '<select id="retMethod">' + options(methodOptions(), 'نقدي') + '</select>') +
            field('ملاحظة', '<input type="text" id="retNote" placeholder="اختياري">') +
          '</div>' +
          '<div class="rows narrow" style="margin-top:12px">' +
            line('قيمة المرتجع', '<span id="retTotal">0.00</span>', 'total') +
          '</div>' +
          '<div class="card-foot">' +
            '<span class="muted" style="font-size:12.5px">البضاعة بتطلع من الباتش</span>' +
            '<button class="btn" id="retSave">احفظ المرتجع</button>' +
          '</div>';

        const totalBox = view.querySelector('#retTotal');
        const qtyInputs = () => Array.from(view.querySelectorAll('.ret-qty'));

        const recalc = () => {
          let total = 0;
          qtyInputs().forEach(input => {
            const row = input.closest('tr');
            const price = open.find(l => String(l.id) === row.dataset.line).unit_price;
            total += (Number(input.value) || 0) * Number(price);
          });
          totalBox.textContent = money(total);
        };

        qtyInputs().forEach(input => input.addEventListener('input', recalc));

        view.querySelector('#retSave').addEventListener('click', async event => {
          const button = event.currentTarget;
          const lines = [];
          let bad = false;
          qtyInputs().forEach(input => {
            const row = input.closest('tr');
            const value = Number(input.value) || 0;
            const line = open.find(l => String(l.id) === row.dataset.line);
            if (value > line.max_qty + 0.0009) bad = true;
            if (value > 0) lines.push({ purchase_line_id: Number(row.dataset.line), qty: value });
          });

          if (bad) { toast('فيه كمية أكبر من المتاح', 'bad'); return; }
          if (!lines.length) { toast('اكتب كمية في بند واحد على الأقل', 'bad'); return; }

          button.disabled = true;
          button.textContent = 'بيحفظ…';
          try {
            const doc = await API.post('/purchase-returns', {
              date: view.querySelector('#retDate').value,
              purchase_id: Number(pick.value),
              lines,
              received_amount: Number(view.querySelector('#retReceived').value) || 0,
              method: view.querySelector('#retMethod').value,
              notes: view.querySelector('#retNote').value,
            });
            toast('اتحفظ المرتجع ' + doc.number);
            await window.Screens.returns.render(view);
          } catch (error) {
            toast(error.message, 'bad');
            button.disabled = false;
            button.textContent = 'احفظ المرتجع';
          }
        });

        recalc();
      }

      pick.addEventListener('change', loadLines);
      await loadLines();
    }

    // ---------- تالف / هالك ----------
    async function damageTab() {
      const [itemsList, damages] = await Promise.all([
        API.get('/items'),
        API.get('/damages'),
      ]);

      const itemOptions = itemsList.map(item => ({
        value: item.code, label: item.code + ' — ' + item.name,
      }));

      const rows = damages.slice(0, 20).map(damage => [
        '<span class="tag grey">' + esc(damage.number) + '</span>' +
          '<span class="line-hint">' + esc(damage.date) + '</span>',
        esc(damage.item_name),
        '<span class="num">' + qty(damage.qty) + '</span>',
        money(damage.cost),
        esc(damage.reason || ''),
      ]);

      box.innerHTML = card('تالف / هالك',
        '<div class="form-grid">' +
          field('الصنف', '<select id="damageItem">' + options(itemOptions) + '</select>') +
          field('الباتش', '<select id="damageBatch"></select>') +
          field('الكمية', '<input type="number" id="damageQty" step="0.001" min="0">') +
          field('السبب', '<select id="damageReason">' + options(
            DAMAGE_REASONS.map(reason => ({ value: reason, label: reason }))) + '</select>') +
          field('التاريخ', '<input type="date" id="damageDate" value="' + today() + '">') +
          field('ملاحظة', '<input type="text" id="damageNote" placeholder="اختياري">') +
        '</div>' +
        '<div class="card-foot">' +
          '<span class="muted" style="font-size:12.5px">بتطلع من المخزن بتكلفتها — مفيش فلوس بتتحرك</span>' +
          '<button class="btn" id="damageSave">سجّل الهالك</button>' +
        '</div>',
        'بضاعة اتلفت أو انتهت صلاحيتها'
      ) +
      card('آخر الهالك',
        table(['المستند', 'الصنف', 'الكمية', 'التكلفة', 'السبب'], rows, {
          empty: 'مفيش هالك مسجل',
          hideOnPhone: [4],
        }),
        'آخر ٢٠ مستند'
      );

      const itemPick = view.querySelector('#damageItem');
      const batchPick = view.querySelector('#damageBatch');

      async function loadBatches() {
        batchPick.innerHTML = '<option value="">بيجيب الباتشات…</option>';
        const batches = await API.get('/stock/batches', { item: itemPick.value });
        if (!batches.length) {
          batchPick.innerHTML = '<option value="">مفيش باتش فيه كمية</option>';
          return;
        }
        batchPick.innerHTML = options(batches.map(batch => ({
          value: batch.batch_no,
          label: batch.batch_no + ' — باقي ' + qty(batch.qty_remaining),
        })));
      }

      itemPick.addEventListener('change', loadBatches);
      await loadBatches();

      view.querySelector('#damageSave').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = 'بيسجل…';
        try {
          const damage = await API.post('/damages', {
            date: view.querySelector('#damageDate').value,
            item: itemPick.value,
            batch: batchPick.value,
            qty: Number(view.querySelector('#damageQty').value) || 0,
            reason: view.querySelector('#damageReason').value,
            note: view.querySelector('#damageNote').value,
          });
          toast('اتسجل هالك ' + damage.number + ' — ' + money(damage.cost));
          await window.Screens.returns.render(view);
        } catch (error) {
          toast(error.message, 'bad');
          button.disabled = false;
          button.textContent = 'سجّل الهالك';
        }
      });
    }

    // ---------- الحركات ----------
    async function logTab() {
      const [damages, saleReturns, purchaseReturns] = await Promise.all([
        API.get('/damages'),
        API.get('/sale-returns'),
        API.get('/purchase-returns'),
      ]);

      const rows = [];
      damages.forEach(damage => rows.push({
        date: damage.date,
        cells: [
          esc(damage.date),
          '<span class="tag warn">هالك</span>',
          '<span class="tag grey">' + esc(damage.number) + '</span>',
          esc(damage.item_name),
          '<span class="num">' + qty(damage.qty) + '</span>',
          money(damage.cost),
          '—',
        ],
      }));
      saleReturns.forEach(doc => rows.push({
        date: doc.date,
        cells: [
          esc(doc.date),
          '<span class="tag bad">مرتجع بيع</span>',
          '<span class="tag grey">' + esc(doc.number) + '</span>',
          esc(doc.customer_name),
          '—',
          money(doc.total),
          money(doc.refund_amount),
        ],
      }));
      purchaseReturns.forEach(doc => rows.push({
        date: doc.date,
        cells: [
          esc(doc.date),
          '<span class="tag ok">مرتجع شراء</span>',
          '<span class="tag grey">' + esc(doc.number) + '</span>',
          esc(doc.supplier_name),
          '—',
          money(doc.total),
          money(doc.received_amount),
        ],
      }));

      rows.sort((a, b) => (a.date < b.date ? 1 : -1));

      return card('آخر الحركات',
        table(['التاريخ', 'النوع', 'المستند', 'الطرف', 'الكمية', 'القيمة', 'كاش'], rows, {
          empty: 'مفيش مرتجعات ولا هالك لسه',
          hideOnPhone: [2, 4],
        }),
        'مرتجعات وهالك'
      );
    }

    // ---------- الرسم ----------
    const builders = { sale: saleTab, purchase: purchaseTab, damage: damageTab, log: logTab };

    async function paint() {
      view.querySelectorAll('#returnTabs button').forEach(button => {
        button.classList.toggle('active', button.dataset.tab === state.tab);
      });
      box.innerHTML = loading();
      try {
        const html = await builders[state.tab]();
        if (html) box.innerHTML = html;
      } catch (error) {
        box.innerHTML = failed(error);
      }
      const active = view.querySelector('#returnTabs button.active');
      if (active) active.scrollIntoView({ inline: 'center', block: 'nearest' });
    }

    view.querySelectorAll('#returnTabs button').forEach(button => {
      button.addEventListener('click', () => {
        state.tab = button.dataset.tab;
        window.Screens.returns.lastTab = state.tab;
        paint();
      });
    });

    await paint();
  },
};

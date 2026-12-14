/*
  app.js — التنقل: أي شاشة بتفتح، وإزاي بنتنقل بينها.

  كل شاشة ملف لوحده في مجلد screens/، وكلها بترجع كائن فيه:
      title   = اسم الشاشة
      render  = دالة بتملا المكان اللي فوق

  العنوان في المتصفح هو اللي بيحدد الشاشة: #/sale يعني فاتورة بيع.
  عشان كده تقدر تعمل refresh وتفضل في نفس الشاشة.
*/

// الشاشات بقت بتيجي من /apps — يعني من سجل التطبيقات اللي في السيرفر.
// كل تطبيق مفتوح للشركة بيضيف شاشاته، والمقفول مش بيظهر خالص.
let SCREENS = [];

function applyApps(data) {
  const names = {};
  for (const app of data.apps || []) names[app.key] = app.name;
  SCREENS = (data.screens || []).map(row => ({
    id: row.key,
    title: row.title,
    group: names[row.app] || '',
    app: row.app,
  }));
  if (!SCREENS.length) {
    SCREENS = [{ id: 'dashboard', title: 'اللوحة', group: 'الشغل اليومي', app: 'dashboard' }];
  }
}

// اللي بيظهر في شريط الموبايل تحت، والباقي في «المزيد»
let PRIMARY = [];

function pickPrimary() {
  const wanted = ['dashboard', 'sale', 'purchase', 'warehouse'];
  PRIMARY = wanted.filter(id => SCREENS.some(screen => screen.id === id));
  for (const screen of SCREENS) {
    if (PRIMARY.length >= 4) break;
    if (screen.id !== 'settings' && !PRIMARY.includes(screen.id)) PRIMARY.push(screen.id);
  }
}

function screenById(id) {
  return SCREENS.find(s => s.id === id) || SCREENS[0];
}

function screenExists(id) {
  return SCREENS.some(screen => screen.id === id);
}

function currentId() {
  const raw = (location.hash || '').replace('#/', '').replace('#', '');
  return screenById(raw).id;
}

// ---------- التنقل ----------
function go(id) {
  closeSheet();
  if (currentId() === id) {
    route();
  } else {
    location.hash = '#/' + id;
  }
}

// ---------- القايمة الجانبية (لابتوب) ----------
function buildSidebar() {
  const sidebar = document.getElementById('sidebar');
  const groups = [];

  for (const screen of SCREENS) {
    let group = groups.find(g => g.name === screen.group);
    if (!group) {
      group = { name: screen.group, items: [] };
      groups.push(group);
    }
    group.items.push(screen);
  }

  let html =
    '<div class="side-brand"><span class="mark">C</span>' +
    '<div><div class="brand-name">كريميزا</div>' +
    '<div class="muted" style="font-size:11.5px">نظام الشغل</div></div></div>';

  for (const group of groups) {
    // تطبيق بشاشة واحدة اسمها زي اسمه: مش محتاجين عنوان مكرر
    const single = group.items.length === 1 && group.items[0].title === group.name;
    html += '<div class="side-group">' +
      (single ? '' : '<span>' + esc(group.name) + '</span>');
    for (const screen of group.items) {
      html += '<button class="side-link" data-go="' + screen.id + '">' + esc(screen.title) + '</button>';
    }
    html += '</div>';
  }

  sidebar.innerHTML = html;
}

// ---------- شريط الموبايل ----------
function buildBottomNav() {
  const nav = document.getElementById('bottomnav');
  let html = '';

  for (const id of PRIMARY) {
    const screen = screenById(id);
    html +=
      '<button data-go="' + id + '"><span class="dot"></span>' +
      '<span>' + esc(screen.title.replace('فاتورة ', '')) + '</span></button>';
  }

  html += '<button data-more="1"><span class="dot"></span><span>المزيد</span></button>';
  nav.innerHTML = html;
}

// ---------- ورقة «المزيد» ----------
function buildSheet() {
  const body = document.getElementById('sheetBody');
  let html = '';

  for (const screen of SCREENS) {
    if (PRIMARY.includes(screen.id)) continue;
    html += '<button data-go="' + screen.id + '">' + esc(screen.title) + '</button>';
  }
  body.innerHTML = html;
}

function openSheet() {
  document.getElementById('sheet').hidden = false;
}

function closeSheet() {
  const sheet = document.getElementById('sheet');
  if (sheet) sheet.hidden = true;
}

// ---------- تعليم الشاشة الحالية ----------
function markActive(id) {
  document.querySelectorAll('[data-go]').forEach(button => {
    button.classList.toggle('active', button.dataset.go === id);
  });
  const moreButton = document.querySelector('[data-more]');
  if (moreButton) moreButton.classList.toggle('active', !PRIMARY.includes(id));
}

// ---------- رسم الشاشة ----------
async function route() {
  const raw = (location.hash || '').replace(/^#\/?/, '');

  // رسالة الحفظ اللي كانت على الشاشة اللي فاتت متطلعش على الجديدة
  const toastBox = document.getElementById('toast');
  if (toastBox) toastBox.hidden = true;

  // الفاتورة اللي تتطبع: #/print/sale/7 — صفحة لوحدها من غير قايمة ولا شريط
  const printed = raw.match(/^print\/(sales?|purchases?|quotations?)\/(\d+)$/);
  if (printed && window.Print) {
    const kind = printed[1].replace(/s$/, '');
    const view = document.getElementById('view');
    const title = kind === 'quotation'
      ? 'عرض سعر'
      : (kind === 'sale' ? 'فاتورة بيع' : 'فاتورة شراء');
    document.body.classList.add('printing');
    document.getElementById('screenTitle').textContent = title;
    document.title = title + ' — كريميزا';
    view.innerHTML = loading();
    window.scrollTo(0, 0);
    await window.Print.render(view, kind, printed[2]);
    return;
  }
  document.body.classList.remove('printing');

  const id = currentId();
  if (!screenExists(id)) {
    // الشاشة دي بتاعة تطبيق مقفول — بنرجّعه للوحة
    location.hash = '#/dashboard';
    return;
  }
  const screen = screenById(id);
  const view = document.getElementById('view');

  document.getElementById('screenTitle').textContent = screen.title;
  document.title = screen.title + ' — كريميزا';
  markActive(id);

  const implementation = window.Screens && window.Screens[id];
  if (!implementation) {
    view.innerHTML = notice('الشاشة «' + esc(screen.title) + '» لسه مش متوصلة.', 'warn');
    return;
  }

  view.innerHTML = loading();
  window.scrollTo(0, 0);

  try {
    await implementation.render(view);
  } catch (error) {
    view.innerHTML = failed(error);
  }
}

// ---------- الشركات ----------
async function loadCompanies() {
  const select = document.getElementById('companySwitch');
  if (!select) return;
  try {
    const data = await API.get('/companies');
    select.innerHTML = (data.companies || []).map(company =>
      '<option value="' + company.id + '"' + (company.id === data.active ? ' selected' : '') + '>' +
      esc(company.name) + (company.currency ? ' — ' + esc(company.currency) : '') +
      '</option>').join('');
    const active = (data.companies || []).find(company => company.id === data.active);
    if (active) {
      document.querySelectorAll('.brand-name').forEach(node => {
        node.textContent = active.name;
      });
      document.title = document.title.replace('كريميزا', active.name);
    }
    select.onchange = async () => {
      select.disabled = true;
      try {
        await API.post('/companies/switch', { id: Number(select.value) });
        location.reload();
      } catch (error) {
        toast(error.message, 'bad');
        select.disabled = false;
      }
    };
  } catch (error) {
    select.hidden = true;
  }
}

// ---------- التشغيل ----------
document.addEventListener('click', event => {
  const goButton = event.target.closest('[data-go]');
  if (goButton) {
    go(goButton.dataset.go);
    return;
  }
  // زرار الطباعة: أي حاجة عليها data-print="sale/7" بتفتح صفحة الفاتورة
  const printButton = event.target.closest('[data-print]');
  if (printButton) {
    closeSheet();
    location.hash = '#/print/' + printButton.dataset.print;
    return;
  }
  // اطبع الشاشة اللي مفتوحة دلوقتي
  if (event.target.closest('#printScreen')) {
    if (window.Print && window.Print.screen) window.Print.screen();
    return;
  }
  if (event.target.closest('[data-more]')) {
    openSheet();
    return;
  }
  if (event.target.id === 'sheet') {
    closeSheet();
  }
});

window.addEventListener('hashchange', route);

// ---------- شاشة الدخول (لو تسجيل الدخول مفتوح) ----------
function showLogin() {
  const view = document.getElementById('view');
  document.getElementById('screenTitle').textContent = 'دخول';
  document.title = 'دخول — كريميزا';

  view.innerHTML =
    '<div class="login-card">' +
      '<h2>كريميزا</h2>' +
      '<p>اكتب اسم المستخدم والباسورد عشان تفتح النظام.</p>' +
      '<form id="loginForm" autocomplete="on">' +
        '<div class="field"><label>اسم المستخدم</label>' +
          '<input type="text" name="username" autocomplete="username"></div>' +
        '<div class="field" style="margin-top:10px"><label>الباسورد</label>' +
          '<input type="password" name="password" autocomplete="current-password"></div>' +
        '<button class="btn" type="submit" style="margin-top:16px;width:100%">دخول</button>' +
      '</form>' +
    '</div>';

  view.querySelector('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button');
    button.disabled = true;
    button.textContent = 'بيدخل…';
    try {
      await API.post('/login', {
        username: form.querySelector('[name="username"]').value.trim(),
        password: form.querySelector('[name="password"]').value,
      });
      location.reload();
    } catch (error) {
      toast(error.message, 'bad');
      button.disabled = false;
      button.textContent = 'دخول';
    }
  });
}

async function start() {
  document.getElementById('todayLabel').textContent = longDate(today());

  // تسجيل الدخول مفتوح؟ لازم ندخل الأول
  let session = { login_required: false };
  try {
    session = await API.get('/me');
  } catch (error) {
    session = { login_required: false };
  }

  if (session.login_required && !session.user) {
    document.body.classList.add('auth-mode');
    showLogin();
    return;
  }

  document.body.classList.remove('auth-mode');
  await loadCompanies();
  try {
    applyApps(await API.get('/apps'));
  } catch (error) {
    applyApps({ apps: [], screens: [] });
  }
  pickPrimary();
  try {
    const settings = await API.get('/settings');
    setCurrency(settings.currency);
  } catch (error) {
    setCurrency('ج.م');
  }
  buildSidebar();
  buildBottomNav();
  buildSheet();
  if (!location.hash) location.hash = '#/dashboard';
  route();
}

// لو فيه كود قفل على الجهاز، بنطلب الكود الأول وبعدين بنشغّل البرنامج
if (window.CremizaLock && window.CremizaLock.locked()) {
  window.CremizaLock.show(start);
} else {
  start();
}

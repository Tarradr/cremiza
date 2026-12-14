/*
  lock.js — قفل بكود على الجهاز.

  ده قفل بيمنع أي حد يفتح البرنامج من غير الكود. بس لازم تكون فاهم:
  البيانات نفسها مش مشفّرة، وأي حد بيفتح أدوات المتصفح يقدر يتخطاه.
  يعني ده قفل «يمنع العابرين»، مش حماية حقيقية زي حساب بكلمة سر على سيرفر.
*/

window.CremizaLock = {
  locked() {
    const state = readUsers();
    if (!state.pin) return false;
    try {
      return window.sessionStorage.getItem('cremiza_unlocked') !== '1';
    } catch (error) {
      return true;
    }
  },

  unlock(pin) {
    const state = readUsers();
    if (hashPin(pin) !== state.pin) return false;
    try {
      window.sessionStorage.setItem('cremiza_unlocked', '1');
    } catch (error) { /* المتصفح قافل التخزين المؤقت */ }
    return true;
  },

  lockAgain() {
    try {
      window.sessionStorage.removeItem('cremiza_unlocked');
    } catch (error) { /* مش مشكلة */ }
    location.reload();
  },

  show(start) {
    document.body.innerHTML =
      '<div class="login-card" style="margin:60px auto;max-width:340px">' +
        '<h2>كريميزا</h2>' +
        '<p class="muted" style="font-size:13px">اكتب الكود اللي ظبّطته عشان تفتح النظام.</p>' +
        '<form id="lockForm">' +
          '<div class="field"><label>الكود</label>' +
            '<input type="password" inputmode="numeric" name="pin" autocomplete="off"></div>' +
          '<div id="lockError" style="margin-top:10px"></div>' +
          '<button class="btn" type="submit" style="margin-top:14px;width:100%">افتح</button>' +
        '</form>' +
      '</div>';

    const form = document.getElementById('lockForm');
    form.addEventListener('submit', event => {
      event.preventDefault();
      const box = document.getElementById('lockError');
      if (window.CremizaLock.unlock(form.querySelector('[name="pin"]').value)) {
        location.reload();
      } else {
        box.innerHTML = '<div class="notice bad">الكود مش صح</div>';
      }
    });
    form.querySelector('[name="pin"]').focus();
  },
};

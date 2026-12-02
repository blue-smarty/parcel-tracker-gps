const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup(identity, role) {
  const elements = {
    signInForm: { addEventListener: (type, listener) => { elements.signInForm.submit = listener; } },
    signInButton: { disabled: false },
    signInUsername: { value: 'user@example.com' },
    signInPassword: { value: 'password' },
    authMessage: { textContent: '', className: 'form-message', classList: { add() {} } }
  };
  let storedSession = null;
  const pp = {
    byId: id => elements[id] || null,
    api: async () => identity,
    session: {
      get: () => storedSession,
      set: value => { storedSession = value; },
      clear: () => { storedSession = null; }
    },
    basicAuthorization: () => 'Basic credentials',
    setMessage: (id, message, kind = '') => {
      elements[id].textContent = message;
      elements[id].kind = kind;
    }
  };
  const window = { location: { href: '', search: '', replace() {} } };
  const source = fs.readFileSync(path.join(__dirname, '../../main/resources/static/auth.js'), 'utf8');
  vm.runInNewContext(source, {
    PP: pp, document: { body: { dataset: { loginRole: role, loginLabel: role.toLowerCase() } } },
    window, URLSearchParams
  });
  return { elements, pp, window };
}

test('rejects credentials for a different login area', async () => {
  const { elements, pp, window } = setup({ role: 'ADMIN' }, 'CUSTOMER');
  await elements.signInForm.submit({ preventDefault() {} });
  assert.equal(pp.session.get(), null);
  assert.equal(window.location.href, '');
  assert.match(elements.authMessage.textContent, /customer accounts/i);
  assert.equal(elements.signInPassword.value, '');
});

test('redirects a matching account to its portal', async () => {
  const { elements, pp, window } = setup({ role: 'COURIER', username: 'C-101' }, 'COURIER');
  await elements.signInForm.submit({ preventDefault() {} });
  assert.equal(window.location.href, '/courier.html');
  assert.equal(pp.session.get().role, 'COURIER');
});

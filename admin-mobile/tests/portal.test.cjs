const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/portal.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const portalExports = {};
vm.runInNewContext(compiled, { exports: portalExports, URL });
const { getPortalOrigin, navigationTarget } = portalExports;

test('requires a clean HTTPS backend origin', () => {
  assert.equal(getPortalOrigin('https://example.com:443/'), 'https://example.com');
  for (const input of [undefined, '', 'http://example.com', 'https://user:pass@example.com', 'https://example.com/path', 'https://example.com/?q=1', 'https://example.com/#x', 'not a url']) {
    assert.equal(getPortalOrigin(input), null);
  }
});

test('keeps only the configured HTTPS origin in the portal', () => {
  const origin = 'https://example.com';
  assert.equal(navigationTarget('https://example.com/admin.html#fleet', origin), 'portal');
  assert.equal(navigationTarget('https://example.com:443/dispatch.html', origin), 'portal');
  assert.equal(navigationTarget('https://example.com.evil.test/', origin), 'external');
  assert.equal(navigationTarget('https://example.com:8443/', origin), 'external');
  for (const input of ['http://example.com/', 'javascript:alert(1)', 'https://user@example.com/', 'invalid']) {
    assert.equal(navigationTarget(input, origin), 'blocked');
  }
});

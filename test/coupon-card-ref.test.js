'use strict';
// Render only the Companion's card function, with synthetic public coupon rows. The
// popup's extension startup, page access, reporting and clipboard are not part of this test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const fmt = require('../browser/lib/format');

const source = fs.readFileSync(path.join(__dirname, '../browser/popup.js'), 'utf8');
function part(from, to) {
    const a = source.indexOf(from), b = source.indexOf(to, a);
    assert.ok(a >= 0 && b > a, 'the popup renderer is present');
    return source.slice(a, b);
}
function node(tag) {
    return {
        tag, attrs: {}, children: [], textContent: '',
        setAttribute(k, value) { this.attrs[k] = String(value); },
        addEventListener() {},
        appendChild(child) { this.children.push(child); },
    };
}
const render = vm.runInNewContext(
    part('    function el(tag, attrs)', '    function show()')
    + part('    function couponNode(c, connected)', '    /** The hand-off buttons:')
    + '\ncouponNode',
    { fmt, document: { createElement: node, createTextNode: (text) => ({ text }) } },
);
const sample = { id: 'cpn_example-1', active: true, title: 'Sample offer', code: 'EXAMPLE', status: 'unknown' };
for (const connected of [false, true]) {
    const card = render(sample, connected);
    assert.equal(card.tag, 'article');
    assert.equal(card.className, 'coupon');
    assert.equal(card.attrs['data-ov-view'], 'coupons:coupon:cpn_example-1', 'the card names the canonical coupon ID');
    assert.equal(card.children[0].textContent, sample.title);
    assert.equal(render({ ...sample, id: 'cpn_example-2', code: sample.code }, connected).attrs['data-ov-view'], 'coupons:coupon:cpn_example-2', 'same words, distinct IDs');
    assert.equal(render({ ...sample, code: 'REVISED' }, connected).attrs['data-ov-view'], card.attrs['data-ov-view'], 'revised words, same ID');
    for (const id of ['a', 'a'.repeat(119), 'a'.repeat(120)]) {
        assert.equal(render({ ...sample, id }, connected).attrs['data-ov-view'], 'coupons:coupon:' + id);
    }
    for (const changed of [{ id: undefined }, { id: '' }, { id: 'a b' }, { id: 'a'.repeat(121) }, { active: undefined }, { active: false }]) {
        assert.equal(render({ ...sample, ...changed }, connected).attrs['data-ov-view'], undefined, 'no unconfirmed item marker');
    }
}
console.log('  ok  public coupon cards carry their canonical ID, not their displayed code');

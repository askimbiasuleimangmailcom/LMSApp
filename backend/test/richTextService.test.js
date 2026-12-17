const test = require('node:test');
const assert = require('node:assert/strict');
const { getRichTextPlainText, sanitizeRichText } = require('../services/richTextService');

test('preserves supported formatting while removing executable markup', () => {
  const formatted = sanitizeRichText(
    '<p style="text-align: center"><strong>Bold</strong> ' +
    '<u>underlined</u> <span style="color:#ff0000">red</span></p>' +
    '<script>alert(1)</script><img src=x onerror=alert(1)>',
  );

  assert.match(formatted, /<strong>Bold<\/strong>/);
  assert.match(formatted, /<u>underlined<\/u>/);
  assert.match(formatted, /color:#ff0000/);
  assert.match(formatted, /text-align:center/);
  assert.doesNotMatch(formatted, /script|onerror|<img/i);
});

test('rejects unsafe link protocols and unsafe style properties', () => {
  const formatted = sanitizeRichText(
    '<p style="background-image:url(javascript:alert(1));text-align:right">Text</p>' +
    '<a href="javascript:alert(1)">unsafe link</a>',
  );

  assert.doesNotMatch(formatted, /javascript|background-image/i);
  assert.match(formatted, /text-align:right/);
});

test('preserves selected typography and spacing while rejecting arbitrary CSS', () => {
  const formatted = sanitizeRichText(
    '<p style="line-height:1.5;margin-bottom:16px;position:fixed">Paragraph</p>' +
    '<span style="font-family:Arial, sans-serif;font-size:24px">Styled</span>' +
    '<span style="font-family:expression(alert(1));font-size:999px">Unsafe</span>',
  );

  assert.match(formatted, /line-height:1\.5/);
  assert.match(formatted, /margin-bottom:16px/);
  assert.match(formatted, /font-family:Arial, sans-serif/);
  assert.match(formatted, /font-size:24px/);
  assert.doesNotMatch(formatted, /position:fixed|expression|999px/i);
});

test('preserves TipTap color-picker RGB colors and line spacing through repeated sanitization', () => {
  const editorHtml = '<p style="margin-bottom:16px">' +
    '<span style="color: rgb(255, 0, 0); font-size: 24px; line-height: 1.5">' +
    '<mark style="background-color: rgb(0, 255, 0); color: inherit">Formatted</mark>' +
    '</span></p>';
  const saved = sanitizeRichText(editorHtml);
  const fetched = sanitizeRichText(saved);

  assert.match(fetched, /color:rgb\(255,\s*0,\s*0\)/);
  assert.match(fetched, /background-color:rgb\(0,\s*255,\s*0\)/);
  assert.match(fetched, /line-height:1\.5/);
  assert.match(fetched, /margin-bottom:16px/);
});

test('extracts readable text for length validation', () => {
  assert.equal(getRichTextPlainText('<p>Bold <strong>text &amp; more</strong></p>'), 'Bold text & more');
});

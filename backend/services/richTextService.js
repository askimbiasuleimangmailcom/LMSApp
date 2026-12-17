const sanitizeHtml = require('sanitize-html');

const allowedTags = [
  'a',
  'blockquote',
  'br',
  'code',
  'em',
  'h1',
  'h2',
  'h3',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'u',
  'ul',
];

const allowedFontFamily = /^(Arial, sans-serif|Georgia, serif|Times New Roman, serif|Verdana, sans-serif|Courier New, monospace)$/i;
const allowedFontSize = /^(12|14|16|18|24|32)px$/;
const allowedLineHeight = /^(1|1\.15|1\.25|1\.5|1\.75|2)$/;
const allowedParagraphSpacing = /^(0|4|8|12|16|24|32)px$/;
const rgbChannel = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const allowedColor = new RegExp(
  `^(?:#[0-9a-f]{3,8}|rgb\\(\\s*${rgbChannel}\\s*,\\s*${rgbChannel}\\s*,\\s*${rgbChannel}\\s*\\)|rgba\\(\\s*${rgbChannel}\\s*,\\s*${rgbChannel}\\s*,\\s*${rgbChannel}\\s*,\\s*(?:0(?:\\.\\d+)?|1(?:\\.0+)?)\\s*\\))$`,
  'i',
);

const richTextOptions = {
  allowedTags,
  allowedAttributes: {
    a: ['href', 'rel', 'target'],
    mark: ['style'],
    p: ['style'],
    h1: ['style'],
    h2: ['style'],
    h3: ['style'],
    span: ['style'],
  },
  allowedStyles: {
    h1: {
      'text-align': [/^(left|right|center|justify)$/],
      'line-height': [allowedLineHeight],
      'margin-bottom': [allowedParagraphSpacing],
    },
    h2: {
      'text-align': [/^(left|right|center|justify)$/],
      'line-height': [allowedLineHeight],
      'margin-bottom': [allowedParagraphSpacing],
    },
    h3: {
      'text-align': [/^(left|right|center|justify)$/],
      'line-height': [allowedLineHeight],
      'margin-bottom': [allowedParagraphSpacing],
    },
    p: {
      'text-align': [/^(left|right|center|justify)$/],
      'line-height': [allowedLineHeight],
      'margin-bottom': [allowedParagraphSpacing],
    },
    mark: {
      color: [allowedColor],
      'background-color': [allowedColor],
    },
    span: {
      color: [allowedColor],
      'background-color': [allowedColor],
      'font-family': [allowedFontFamily],
      'font-size': [allowedFontSize],
      'line-height': [allowedLineHeight],
    },
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      rel: 'noopener noreferrer',
      target: '_blank',
    }),
  },
};

const sanitizeRichText = (content) => {
  if (typeof content !== 'string') return '';
  return sanitizeHtml(content, richTextOptions);
};

const decodeHtmlEntities = (text) => text
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&#(\d+);/g, (match, code) => {
    const point = Number(code);
    return point <= 0x10ffff ? String.fromCodePoint(point) : match;
  })
  .replace(/&#x([0-9a-f]+);/gi, (match, code) => {
    const point = parseInt(code, 16);
    return point <= 0x10ffff ? String.fromCodePoint(point) : match;
  });

const getRichTextPlainText = (content) => decodeHtmlEntities(
  sanitizeHtml(sanitizeRichText(content), {
    allowedTags: [],
    allowedAttributes: {},
  })
);

module.exports = {
  getRichTextPlainText,
  sanitizeRichText,
};

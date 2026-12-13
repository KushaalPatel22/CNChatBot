// Small syntax highlighter. Builds DOM nodes with textContent, so code is never run as HTML.
const KEYWORDS = new Set(('abstract and as async await bool boolean break case catch char class const continue ' +
  'def default delete do double echo elif else enum except export extends False false final finally float for ' +
  'from function if implements import in include int interface is lambda let long new None not null or ' +
  'package pass private protected public raise return short static struct super switch this throw throws ' +
  'True true try typedef typeof undefined unsigned using var void while with yield').split(' '));
const SQL = new Set(('select from where insert into values update set delete create table drop alter join ' +
  'left right inner outer on group by order having limit and or not null primary key foreign references ' +
  'distinct as count sum avg min max index view union').split(' '));

function highlight(code, lang) {
  const comment = ['python', 'php'].includes(lang) ? '#[^\\n]*|' : '';
  const slash = lang === 'python' ? '' : '\\/\\/[^\\n]*|';
  const dash = lang === 'sql' ? '--[^\\n]*|' : '';
  const pattern = new RegExp(
    `(${comment}${slash}${dash}\\/\\*[\\s\\S]*?\\*\\/|<!--[\\s\\S]*?-->)` +   // 1 comment
    '|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)' + // 2 string
    '|(<\\/?[A-Za-z][\\w-]*|\\/?>)' +                                          // 3 tag
    '|(\\b\\d+(?:\\.\\d+)?\\b)' +                                              // 4 number
    '|([A-Za-z_]\\w*)',                                                        // 5 word
    'g');

  const out = document.createDocumentFragment();
  let last = 0;
  for (const m of code.matchAll(pattern)) {
    let cls = m[1] ? 'com' : m[2] ? 'str' : m[3] ? (lang === 'html' ? 'tag' : '') : m[4] ? 'num' : '';
    if (m[5]) {
      const isKey = lang === 'sql' ? SQL.has(m[5].toLowerCase()) : KEYWORDS.has(m[5]);
      if (isKey) cls = 'key';
      else if (code[m.index + m[5].length] === '(') cls = 'fn';
    }
    if (!cls) continue;
    out.append(code.slice(last, m.index));
    const span = document.createElement('span');
    span.className = cls;
    span.textContent = m[0];
    out.append(span);
    last = m.index + m[0].length;
  }
  out.append(code.slice(last));
  return out;
}

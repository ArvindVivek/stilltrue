// WP-02: storage-format to text, and the section splitter.
import { describe, expect, it } from 'vitest';
import { SECTION_TEXT_CAP } from '../../src/config';
import { sectionHash, sectionId } from '../../src/index/hash';
import { decodeEntities, splitSections, storageToText, type PageInput } from '../../src/index/split';
import { pick, rng } from '../fixtures/wp02/rng';

const page = (bodyStorage: string, over: Partial<PageInput> = {}): PageInput => ({
  pageId: '101', pageTitle: 'Encryption Policy', spaceKey: 'SEC', pageVersion: 7, bodyStorage, ...over,
});
const anchors = (body: string) => splitSections(page(body)).map((s) => s.anchor);

describe('storageToText', () => {
  it('keeps block breaks as lines and collapses inline whitespace', () => {
    expect(storageToText('<p>One\n   two</p><p>Three<br/>four</p><div>five</div>')).toBe('One two\nThree\nfour\nfive');
  });

  it('decodes named, numeric and hex entities, and Word-paste code points', () => {
    expect(storageToText('<p>A&amp;B &lt;x&gt; &eacute;t&eacute; &#169; &#x2014; &rsquo; &yuml;&divide; &#146;</p>'))
      .toBe('A&B <x> été © — ’ ÿ÷ ’');
    expect(decodeEntities('&bogus; &#0; &#x110000;')).toBe('&bogus; � �');
  });

  it('reads tables row by row, cells joined, even with paragraphs inside cells', () => {
    const html = '<table><tbody><tr><th><p>System</p></th><th>Cadence</th></tr>'
      + '<tr><td><p>Prod</p><p>databases</p></td><td>Quarterly<br/>(Q1 to Q4)</td></tr><tr><td></td><td></td></tr></tbody></table>';
    expect(storageToText(html)).toBe('System | Cadence\nProd databases | Quarterly (Q1 to Q4)');
  });

  it('puts each list item on its own line', () => {
    expect(storageToText('<ul><li>One</li><li><p>Two</p><ul><li>Two a</li></ul></li></ul><ol><li>Three</li></ol>'))
      .toBe('One\nTwo\nTwo a\nThree');
  });

  it('keeps macro bodies and drops macro parameters', () => {
    const html = '<ac:structured-macro ac:name="info" ac:macro-id="x"><ac:parameter ac:name="title">Read me</ac:parameter>'
      + '<ac:rich-text-body><p>Body text.</p></ac:rich-text-body></ac:structured-macro>'
      + '<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">sh</ac:parameter>'
      + '<ac:plain-text-body><![CDATA[echo "a < b"\nexit 0]]></ac:plain-text-body></ac:structured-macro>'
      + '<ac:structured-macro ac:name="toc"><ac:parameter ac:name="maxLevel">3</ac:parameter></ac:structured-macro>';
    expect(storageToText(html)).toBe('Body text.\necho "a < b"\nexit 0');
  });

  it('drops the body of an html macro, which is markup, not prose', () => {
    expect(storageToText('<p>Keep</p><ac:structured-macro ac:name="html"><ac:plain-text-body><![CDATA[<b>x</b>]]></ac:plain-text-body></ac:structured-macro>'))
      .toBe('Keep');
  });

  it('shows link text, or the target title, file name or URL when a link has no body', () => {
    const html = '<p>See <ac:link><ri:page ri:content-title="Backup Policy" /></ac:link>, '
      + '<ac:link><ri:page ri:content-title="Vendor Policy" /><ac:plain-text-link-body><![CDATA[vendor rules]]></ac:plain-text-link-body></ac:link>, '
      + '<ac:link><ri:attachment ri:filename="soc2.pdf" /></ac:link>, '
      + '<ac:link><ri:page ri:content-title="X" /><ac:link-body><strong>bold body</strong></ac:link-body></ac:link> and '
      + '<a href="https://acme.example/trust">the trust page</a>.</p>';
    expect(storageToText(html)).toBe('See Backup Policy, vendor rules, soc2.pdf, bold body and the trust page.');
  });

  it('marks task status and drops task ids', () => {
    const html = '<ac:task-list><ac:task><ac:task-id>1</ac:task-id><ac:task-status>incomplete</ac:task-status>'
      + '<ac:task-body>Rotate keys</ac:task-body></ac:task><ac:task><ac:task-id>2</ac:task-id>'
      + '<ac:task-status>complete</ac:task-status><ac:task-body>Enable MFA</ac:task-body></ac:task></ac:task-list>';
    expect(storageToText(html)).toBe('[ ] Rotate keys\n[x] Enable MFA');
  });

  it('shows dates, and drops struck-through text, emoticons, images, comments and placeholders', () => {
    const html = '<p>Reviewed on <time datetime="2026-11-01" />.</p><p>Uses <del>AES-128</del> AES-256 '
      + '<s>always</s><ac:emoticon ac:name="tick" /></p><!-- hidden --><ac:image><ri:attachment ri:filename="a.png" /></ac:image>'
      + '<ac:placeholder>Type here</ac:placeholder>';
    expect(storageToText(html)).toBe('Reviewed on 2026-11-01.\nUses AES-256');
  });

  it('reads ADF extension content once, not again from its fallback', () => {
    const html = '<ac:adf-extension><ac:adf-node type="panel"><ac:adf-attribute key="panel-type">note</ac:adf-attribute>'
      + '<ac:adf-content><p>Panel text.</p></ac:adf-content></ac:adf-node><ac:adf-fallback><div><p>Panel text.</p></div>'
      + '</ac:adf-fallback></ac:adf-extension>';
    expect(storageToText(html)).toBe('Panel text.');
  });

  it('keeps a literal "<" and an unknown entity as text', () => {
    expect(storageToText('<p>RTO < 4 hours &unknown; 3<5</p>')).toBe('RTO < 4 hours &unknown; 3<5');
  });

  it('never throws on malformed input', () => {
    const cases = ['<p>unclosed', '</p></div>stray', '<a href="x>broken', '<![CDATA[never closed', '<!-- never closed',
      '<h2>Title<p>Body', '<ac:link><ri:page ri:content-title="T"', '&#99999999;', '<<>>', '<table><td>x<tr>y', ''];
    for (const html of cases) expect(() => storageToText(html)).not.toThrow();
    expect(storageToText('<p>unclosed')).toBe('unclosed');
    expect(storageToText('</p></div>stray')).toBe('stray');
  });

  it('property: never throws on random tag soup, and never leaks a whole tag', () => {
    const r = rng(3);
    const parts = ['<', '>', '/', '<p>', '</p>', '<h2>', '</h2>', '<table>', '<td>', '<tr>', '</table>', '&amp;', '&#',
      ';', '"', "'", '=', 'ac:', 'ri:', '<ac:link>', '<ri:page ri:content-title="T"/>', '<![CDATA[', ']]>', '<!--',
      '-->', 'text', ' ', '\n', '<ac:parameter>', '</ac:parameter>', '<del>', 'AES-256', '<br/>', '<ac:task-status>'];
    for (let run = 0; run < 500; run++) {
      const html = Array.from({ length: 1 + Math.floor(r() * 40) }, () => pick(r, parts)).join('');
      expect(() => storageToText(html)).not.toThrow();
      expect(() => splitSections(page(html))).not.toThrow();
      // CDATA is literal text by definition, so only CDATA-free soup is checked for leaked tags.
      if (!html.includes('CDATA')) expect(storageToText(html)).not.toMatch(/<p>|<\/p>|<td>|<br\/>/);
    }
  });
});

describe('splitSections', () => {
  it('splits on h1 to h3, with an intro section titled after the page', () => {
    const sections = splitSections(page('<p>Owned by Security.</p><h1>Scope</h1><p>All systems.</p>'
      + '<h2>Keys</h2><p>Held in KMS.</p><h3>Rotation</h3><p>Every 90 days.</p>'));
    expect(sections.map((s) => [s.anchor, s.heading, s.text])).toEqual([
      ['intro', 'Encryption Policy', 'Owned by Security.'],
      ['scope', 'Scope', 'All systems.'],
      ['keys', 'Keys', 'Held in KMS.'],
      ['rotation', 'Rotation', 'Every 90 days.'],
    ]);
  });

  it('fills every Section field from the page', () => {
    const [s] = splitSections(page('<h2>Keys</h2><p>Held in KMS.</p>'));
    expect(s).toEqual({
      id: sectionId('101', 'keys'), pageId: '101', pageTitle: 'Encryption Policy', spaceKey: 'SEC', pageVersion: 7,
      anchor: 'keys', heading: 'Keys', text: 'Held in KMS.', hash: sectionHash('Held in KMS.'),
    });
  });

  it('keeps h4 to h6 inside their parent section', () => {
    const [s] = splitSections(page('<h2>Encryption</h2><p>AES-256.</p><h4>Exceptions</h4><p>None.</p><h6>Owner</h6><p>CISO</p>'));
    expect(s.text).toBe('AES-256.\nExceptions\nNone.\nOwner\nCISO');
  });

  it('gives duplicate headings distinct, stable anchors', () => {
    const body = '<h2>Access control</h2><p>a</p><h2>Access Control!</h2><p>b</p><h2>Access control</h2><p>c</p>';
    expect(anchors(body)).toEqual(['access-control', 'access-control-2', 'access-control-3']);
    // Appending a section never renames the ones before it.
    expect(anchors(`${body}<h2>Access control</h2><p>d</p>`)).toEqual(
      ['access-control', 'access-control-2', 'access-control-3', 'access-control-4']);
  });

  it('a heading whose slug equals a generated anchor still gets its own', () => {
    expect(anchors('<h2>Keys</h2><p>a</p><h2>Keys</h2><p>b</p><h2>Keys 2</h2><p>c</p>')).toEqual(['keys', 'keys-2', 'keys-2-2']);
  });

  it('holds "intro" for the intro section, and names unsluggable headings "section"', () => {
    expect(anchors('<h2>Intro</h2><p>a</p><h2>日本語</h2><p>b</p><h2>日本語</h2><p>c</p>')).toEqual(['intro-2', 'section', 'section-2']);
  });

  it('drops heading-only sections but keeps their anchor taken', () => {
    expect(anchors('<h1>Production</h1><h2>Access control</h2><p>a</p><h1>Production</h1><p>b</p>'))
      .toEqual(['access-control', 'production-2']);
  });

  it('does not split on empty headings, headings in tables, or headings in skipped content', () => {
    const body = '<h2>Keys</h2><p>a</p><h2><br/></h2><p>b</p>'
      + '<table><tr><td><h2>In a cell</h2></td><td>c</td></tr></table>'
      + '<ac:structured-macro ac:name="info"><ac:parameter ac:name="title"><h2>Param</h2></ac:parameter></ac:structured-macro>'
      + '<del><h2>Struck</h2></del>';
    const sections = splitSections(page(body));
    expect(sections.map((s) => s.anchor)).toEqual(['keys']);
    expect(sections[0].text).toBe('a\nb\nIn a cell | c');
  });

  it('splits on headings inside layouts and expand macros', () => {
    const body = '<ac:layout><ac:layout-section ac:type="two_equal"><ac:layout-cell><h2>Left</h2><p>l</p></ac:layout-cell>'
      + '<ac:layout-cell><h2>Right</h2><ac:structured-macro ac:name="expand"><ac:rich-text-body><h3>Inner</h3><p>i</p>'
      + '</ac:rich-text-body></ac:structured-macro></ac:layout-cell></ac:layout-section></ac:layout>';
    expect(splitSections(page(body)).map((s) => [s.anchor, s.text])).toEqual([['left', 'l'], ['inner', 'i']]);
  });

  it('reads a heading with inline markup, and an unclosed heading', () => {
    expect(splitSections(page('<h2><strong>Data</strong> <em>residency</em></h2><p>EU</p>'))[0].heading).toBe('Data residency');
    expect(splitSections(page('<h2>Keys<p>Held in KMS.</p>')).map((s) => [s.heading, s.text])).toEqual([['Keys', 'Held in KMS.']]);
  });

  it('a page with no headings is one intro section; an empty page has none', () => {
    expect(anchors('<p>Just text.</p>')).toEqual(['intro']);
    expect(anchors('')).toEqual([]);
    expect(anchors('<ac:structured-macro ac:name="toc" />')).toEqual([]);
  });

  it(`caps stored text at ${SECTION_TEXT_CAP} characters but hashes the full text`, () => {
    const long = Array.from({ length: 600 }, (_, k) => `Sentence ${k}.`).join(' ');
    const [a] = splitSections(page(`<h2>Long</h2><p>${long} Tail A.</p>`));
    const [b] = splitSections(page(`<h2>Long</h2><p>${long} Tail B.</p>`));
    expect(a.text.length).toBeLessThanOrEqual(SECTION_TEXT_CAP);
    expect(a.text.length).toBeGreaterThan(SECTION_TEXT_CAP - 200);
    expect(a.text).toBe(b.text);
    expect(a.hash).not.toBe(b.hash);
    expect(a.text.endsWith(' ')).toBe(false);
  });

  it('property: whitespace between and inside tags never changes a section hash', () => {
    const r = rng(5);
    const words = ['Keys', 'rotate', 'every', '90', 'days', 'AES-256', 'except', 'legacy', 'EU', 'data'];
    const ws = ['', ' ', '\n', '\n\t  ', '&nbsp;', '&#160;'];
    for (let run = 0; run < 200; run++) {
      const paras = Array.from({ length: 1 + Math.floor(r() * 4) }, () =>
        Array.from({ length: 1 + Math.floor(r() * 8) }, () => pick(r, words)));
      const clean = `<h2>Section</h2>${paras.map((p) => `<p>${p.join(' ')}</p>`).join('')}`;
      const noisy = `${pick(r, ws)}<h2>${pick(r, ws)}Section${pick(r, ws)}</h2>${pick(r, ws)}`
        + paras.map((p) => `<p>${pick(r, ws)}${p.join(pick(r, [' ', '\n', '  ', '&nbsp;']))}${pick(r, ws)}</p>${pick(r, ws)}`).join('');
      const [a] = splitSections(page(clean));
      const [b] = splitSections(page(noisy));
      expect(b.anchor).toBe(a.anchor);
      expect(b.hash).toBe(a.hash);
    }
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog, makeT } from '../src/i18n';
import { buildDocx, xmlText } from '../src/report/docx';
import { reportBlocks, reportFileName, taskReportDocx, timeOn } from '../src/report/taskReport';
import { crc32 } from '../src/report/zip';
import type { Run } from '../src/ui/journal';

const run = (seconds: number, verdict: Run['verdict'], over: Partial<Run> = {}): Run => ({
  at: `2026-12-28T10:${String(seconds % 60).padStart(2, '0')}:00.000Z`,
  section: 'c-sec',
  sectionTitle: 'Промышленная революция',
  task: 'c-abc',
  taskTitle: 'Из деревни в город',
  verdict,
  misconceptions: [],
  hints: 0,
  reveals: 0,
  seconds,
  ...over,
});

/** The names and contents of a stored zip, read back through its central directory. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const localNameLen = view.getUint16(local + 26, true);
    const data = bytes.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size);
    expect(crc32(data), name).toBe(crc);
    out.set(name, dec.decode(data));
    at += 46 + nameLen;
  }
  return out;
}

beforeAll(() => loadCatalog('ru'));

describe('the Word report', () => {
  it('adds up time across openings of the task and finds the time to the right answer', () => {
    expect(timeOn([run(40, 'wrong'), run(95, 'shallow'), run(30, 'wrong'), run(70, 'deep')])).toEqual({ total: 165, toSolve: 165 });
    expect(timeOn([run(20, 'deep'), run(50, 'deep')])).toEqual({ total: 50, toSolve: 20 });
    expect(timeOn([run(20, 'wrong')]).toSolve).toBeNull();
  });

  it('names the learner, the teacher and every run with its misconceptions', () => {
    const t = makeT('ru');
    const blocks = reportBlocks({
      learner: 'Анна Петрова',
      taskTitle: 'Из деревни в город',
      sectionTitle: 'Промышленная революция',
      author: 'М. И. Иванова',
      runs: [run(40, 'wrong', { misconceptions: [{ id: 'm1', name: 'Фабрики сами тянут людей' }], hints: 1 }), run(95, 'deep', { hints: 1, reveals: 1 })],
      stars: 2,
      lang: 'ru',
      t,
      when: new Date('2026-12-28T12:00:00Z'),
    });
    const text = JSON.stringify(blocks);
    for (const s of ['Анна Петрова', 'М. И. Иванова', 'Фабрики сами тянут людей', 'верно и по верной причине', '2 из 3', '1 мин 35 с']) expect(text).toContain(s);
    const table = blocks.find((b) => b.kind === 'table');
    expect(table && table.kind === 'table' && table.rows).toHaveLength(2);
  });

  it('is a zip Word can open: the parts, their types and well-formed text', () => {
    const t = makeT('ru');
    const bytes = taskReportDocx({ learner: 'A & <B>', taskTitle: 'Task "1"', sectionTitle: 'S', author: 'T', runs: [run(10, 'deep')], stars: 3, lang: 'ru', t });
    const parts = unzip(bytes);
    expect([...parts.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/styles.xml', 'docProps/core.xml']);
    const doc = parts.get('word/document.xml')!;
    expect(doc).toContain('A &amp; &lt;B&gt;');
    expect(doc).not.toMatch(/<B>|& </);
    expect(parts.get('word/styles.xml')).toContain('w:val="ru-RU"');
  });

  it('keeps text safe for XML and file names safe for every system', () => {
    expect(xmlText('a\u0001b<"')).toBe('ab&lt;&quot;');
    expect(reportFileName('Why? / How: "fish"', 'Анна Петрова')).toBe('Root Cause - Why How fish - Анна Петрова.docx');
    expect(reportFileName('Task', '')).toBe('Root Cause - Task.docx');
    expect(buildDocx([], { title: 'x', lang: 'en-GB' }).length).toBeGreaterThan(1000);
  });
});

import { describe, expect, it } from 'vitest';
import { plainText } from '../src/shared/text.js';

describe('plainText', () => {
  it('strips markdown markup but keeps characters inside words', () => {
    expect(plainText('Fixed src/my_file.ts, issue #42 and a*b')).toBe('Fixed src/my_file.ts, issue #42 and a*b');
  });
  it('removes emphasis, headings and quotes', () => {
    expect(plainText('## Title\n> **bold** and _em_ and ~~gone~~ `code`')).toBe('Title bold and em and gone code');
  });
});

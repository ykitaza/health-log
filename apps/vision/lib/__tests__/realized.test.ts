import { cleanNote, dayChoices, NOTE_MAX, otherDayChoices, OTHER_DAYS, pressedCaption } from '../realized';

describe('叶った瞬間の日付と文（D3・D3b）', () => {
  it('今日は日本時間の「日」（UTC にしない。午前4時までは前の日。サーバーの add_realized_moment と同じ）', () => {
    // 日本時間 11/30 の 0:30 は、UTC でも日本時間の暦でもなく、午前4時の区切りで 11/29
    expect(dayChoices(new Date('2026-11-30T00:30:00+09:00'))).toEqual([{ day: '2026-11-29', label: '11/29 今日' }, { day: '2026-11-28', label: '11/28' }]);
    // 日本時間 11/30 の 9:00（UTC では 11/30 0:00）
    expect(dayChoices(new Date('2026-11-30T09:00:00+09:00'))[0]).toEqual({ day: '2026-11-30', label: '11/30 今日' });
  });

  it('月や年をまたいでも前の日を数える。「ほかの日」はおとといから、先の日は出さない', () => {
    const now = new Date('2027-01-01T09:00:00+09:00');
    expect(dayChoices(now).map((c) => c.label)).toEqual(['1/1 今日', '12/31']);
    const others = otherDayChoices(now);
    expect(others).toHaveLength(OTHER_DAYS);
    expect(others[0]).toEqual({ day: '2026-12-30', label: '12/30' });
    expect(others.every((o) => o.day < '2026-12-31')).toBe(true);
  });

  it('押した瞬間の文は日付と「叶った瞬間を残しました」だけ（数や比べる言葉を出さない）', () => {
    expect(pressedCaption('2026-11-30')).toBe('11/30 叶った瞬間を残しました');
    expect(pressedCaption('2026-01-05')).toBe('1/5 叶った瞬間を残しました');
  });

  it('一言は前後の空白を落とし、空なら null、長すぎれば切る', () => {
    expect(cleanNote('  朝会で質問された \n')).toBe('朝会で質問された');
    expect(cleanNote('   ')).toBeNull();
    expect([...(cleanNote('あ'.repeat(NOTE_MAX + 5)) ?? '')]).toHaveLength(NOTE_MAX);
  });
});

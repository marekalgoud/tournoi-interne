import { parsePlayerCsv } from './player-csv';

describe('parsePlayerCsv', () => {
  it('accepts both separators, optional headers, BOM and quoted names', () => {
    expect(parsePlayerCsv('\uFEFFnom;niveau\r\n"Dupont, ""Alice""";5\r\nBob;\r\n').players).toEqual(
      [
        { name: 'Dupont, "Alice"', level: 5 },
        { name: 'Bob', level: null },
      ],
    );
    expect(parsePlayerCsv('"Camille; L.",2\nLou,').players).toEqual([
      { name: 'Camille; L.', level: 2 },
      { name: 'Lou', level: null },
    ]);
  });

  it('rejects the whole file and reports invalid physical lines', () => {
    const result = parsePlayerCsv('nom;niveau\nAlice;2\n\nBob;6\n;3\nLou;2;extra');
    expect(result.players).toEqual([]);
    expect(result.error).toContain('4, 5, 6');
    expect(parsePlayerCsv('"Alice\nBob";2').error).toContain('1');
    expect(parsePlayerCsv('"Alice;2').error).toContain('1');
    expect(parsePlayerCsv('nom;niveau\n').error).toContain('aucun joueur');
  });
});

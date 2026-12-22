import { parsePairCsv, parsePlayerCsv } from './player-csv';

describe('parsePairCsv', () => {
  it('groups two players by pair and preserves their optional levels', () => {
    expect(parsePairCsv('\uFEFFéquipe;joueur;niveau\r\n"Les, Volants";Alice;4\r\n"Les, Volants";Bob;\r\n').pairs)
      .toEqual([{ name: 'Les, Volants', players: [{ name: 'Alice', level: 4 }, { name: 'Bob', level: null }] }]);
    expect(parsePairCsv('team,player,level\nDuo,"Camille; L.",2\nDuo,Lou,5').pairs)
      .toEqual([{ name: 'Duo', players: [{ name: 'Camille; L.', level: 2 }, { name: 'Lou', level: 5 }] }]);
  });

  it('rejects the whole file for incomplete pairs, invalid levels or repeated players', () => {
    for (const csv of [
      'équipe;joueur;niveau\nA;Alice;4\nA;Bob;9',
      'équipe;joueur;niveau\nA;Alice;4',
      'A;Alice;4\nA;Bob;\nB;alice;3\nB;Lou;',
      'A;Alice;4\nA;Bob;\nA;Lou;2',
      'A;"Alice;4\nA;Bob;',
    ]) {
      const result = parsePairCsv(csv);
      expect(result.pairs).toEqual([]);
      expect(result.error).toContain('Aucune paire ajoutée');
    }
    expect(parsePairCsv('équipe;joueur;niveau\n').error).toContain('aucune paire');
  });
});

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

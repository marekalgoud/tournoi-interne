import Papa from 'papaparse';
import { PLAYER_LEVELS, PlayerLevel } from './tournament.model';

export interface PlayerImport {
  name: string;
  level: PlayerLevel | null;
}

export interface PairImport {
  name: string;
  players: PlayerImport[];
}

export function parsePairCsv(text: string): { pairs: PairImport[]; error: string | null } {
  const content = text.replace(/^\uFEFF/, '');
  const candidates = [',', ';'].map((delimiter) => Papa.parse<string[]>(content, { delimiter }));
  const score = (rows: string[][]) => rows.filter((row) => row.length === 3).length;
  const parsed = score(candidates[1].data) > score(candidates[0].data) ? candidates[1] : candidates[0];
  const pairs = new Map<string, PairImport>();
  const pairLines = new Map<string, number[]>();
  const playerLines = new Map<string, number>();
  const invalidLines = new Set<number>();
  const lineNumbers: number[] = [];
  let lineNumber = 1;
  let firstRecord = true;

  for (const [index, row] of parsed.data.entries()) {
    lineNumbers[index] = lineNumber;
    lineNumber += 1 + (row.join('').match(/\r\n|\r|\n/g)?.length ?? 0);
    if (row.length === 1 && !row[0].trim()) continue;

    const pair = row[0]?.trim() ?? '';
    const player = row[1]?.trim() ?? '';
    const levelText = row[2]?.trim() ?? '';
    if (
      firstRecord && row.length === 3 &&
      ['équipe', 'equipe', 'paire', 'team'].includes(pair.toLocaleLowerCase()) &&
      ['joueur', 'player'].includes(player.toLocaleLowerCase()) &&
      ['niveau', 'level'].includes(levelText.toLocaleLowerCase())
    ) {
      firstRecord = false;
      continue;
    }
    firstRecord = false;
    const level = PLAYER_LEVELS.find((value) => String(value) === levelText) ?? null;
    if (
      row.length !== 3 || !pair || !player || /[\r\n]/.test(pair + player) ||
      (levelText && level === null)
    ) {
      invalidLines.add(lineNumbers[index]);
      continue;
    }
    const playerKey = player.toLocaleLowerCase();
    const previousLine = playerLines.get(playerKey);
    if (previousLine !== undefined) {
      invalidLines.add(previousLine);
      invalidLines.add(lineNumbers[index]);
    } else {
      playerLines.set(playerKey, lineNumbers[index]);
    }
    const key = pair.toLocaleLowerCase();
    if (!pairs.has(key)) {
      pairs.set(key, { name: pair, players: [] });
      pairLines.set(key, []);
    }
    pairs.get(key)!.players.push({ name: player, level });
    pairLines.get(key)!.push(lineNumbers[index]);
  }

  for (const [key, pair] of pairs) {
    if (pair.players.length !== 2) {
      for (const line of pairLines.get(key)!) invalidLines.add(line);
    }
  }
  for (const error of parsed.errors) {
    if (error.code !== 'UndetectableDelimiter') {
      invalidLines.add(lineNumbers[error.row ?? 0] ?? 1);
    }
  }
  if (invalidLines.size) {
    const lines = [...invalidLines].sort((a, b) => a - b).join(', ');
    return { pairs: [], error: `CSV invalide : vérifiez les lignes ${lines}. Aucune paire ajoutée.` };
  }
  if (!pairs.size) return { pairs: [], error: 'Le fichier CSV ne contient aucune paire.' };
  return { pairs: [...pairs.values()], error: null };
}

export function parsePlayerCsv(text: string): { players: PlayerImport[]; error: string | null } {
  const content = text.replace(/^\uFEFF/, '');
  const candidates = [',', ';'].map((delimiter) => Papa.parse<string[]>(content, { delimiter }));
  const score = (rows: string[][]): number =>
    rows.reduce((total, row) => {
      if (row.length !== 2) return total + (row.length > 1 ? 1 : 0);
      const value = row[1].trim().toLocaleLowerCase();
      return (
        total +
        (value === '' || /^[1-5]$/.test(value) || value === 'niveau' || value === 'level'
          ? 100
          : 10)
      );
    }, 0);
  const parsed =
    score(candidates[1].data) > score(candidates[0].data) ? candidates[1] : candidates[0];
  const players: PlayerImport[] = [];
  const invalidLines = new Set<number>();
  const lineNumbers: number[] = [];
  let lineNumber = 1;
  let firstRecord = true;

  for (const [index, row] of parsed.data.entries()) {
    lineNumbers[index] = lineNumber;
    lineNumber += 1 + (row.join('').match(/\r\n|\r|\n/g)?.length ?? 0);
    if (row.length === 1 && !row[0].trim()) continue;

    const name = row[0]?.trim() ?? '';
    const levelText = row[1]?.trim() ?? '';
    if (
      firstRecord &&
      row.length === 2 &&
      ['nom', 'nom du joueur', 'joueur', 'name', 'player'].includes(name.toLocaleLowerCase()) &&
      ['niveau', 'level'].includes(levelText.toLocaleLowerCase())
    ) {
      firstRecord = false;
      continue;
    }
    firstRecord = false;

    const level = PLAYER_LEVELS.find((value) => String(value) === levelText) ?? null;
    if (row.length !== 2 || !name || /[\r\n]/.test(name) || (levelText && level === null)) {
      invalidLines.add(lineNumbers[index]);
      continue;
    }
    players.push({ name, level });
  }

  for (const error of parsed.errors) {
    if (error.code !== 'UndetectableDelimiter') {
      invalidLines.add(lineNumbers[error.row ?? 0] ?? 1);
    }
  }
  if (invalidLines.size) {
    const lines = [...invalidLines].sort((a, b) => a - b).join(', ');
    return {
      players: [],
      error: `CSV invalide : vérifiez les lignes ${lines}. Aucun joueur ajouté.`,
    };
  }
  if (!players.length) {
    return { players: [], error: 'Le fichier CSV ne contient aucun joueur.' };
  }
  return { players, error: null };
}

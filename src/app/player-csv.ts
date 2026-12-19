import Papa from 'papaparse';
import { PLAYER_LEVELS, PlayerLevel } from './tournament.model';

export interface PlayerImport {
  name: string;
  level: PlayerLevel | null;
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

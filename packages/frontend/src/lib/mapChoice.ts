/** Whether the site opens on the map: yes, until someone puts it away on this browser */

const KEY = 'map';

export function mapChosen(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'hidden';
  } catch {
    return true;
  }
}

export function chooseMap(open: boolean): void {
  try {
    if (open) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'hidden');
  } catch {
    // Not remembered, but still applied for this visit
  }
}

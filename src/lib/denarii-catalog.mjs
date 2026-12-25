export const DENARII_CATALOG_VERSION = 'launch-2026';

export const DENARII_PACKS = Object.freeze([
  Object.freeze({ id: 'recruit', name: 'Recruit', cents: 500, denarii: 400 }),
  Object.freeze({ id: 'soldier', name: 'Soldier', cents: 1000, denarii: 825 }),
  Object.freeze({ id: 'centurion', name: 'Centurion', cents: 2000, denarii: 1700 }),
  Object.freeze({ id: 'praetorian', name: 'Praetorian', cents: 5000, denarii: 4400 }),
]);

export function findDenariiPack(id) {
  return DENARII_PACKS.find(pack => pack.id === id);
}

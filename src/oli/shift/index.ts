import type { CatSkinConfig } from '../../catSkins';
import { isOli } from '../identity';
import type { ShiftOptions } from './scene';

type Selection = Omit<ShiftOptions, 'old' | 'next'> & {
  old?: CatSkinConfig | null;
  next?: CatSkinConfig | null;
  enabled: boolean;
  changed: boolean;
  standard: (id: string) => boolean;
  valid: () => boolean;
};

let generation = 0;
let cancel: (() => void) | undefined;

/** Leave ordinary handovers alone. A second selection invalidates outstanding loads. */
export function syncOliShift(selection: Selection) {
  const { enabled, changed, old, next, standard } = selection;
  if (enabled && !changed) return;
  const current = ++generation;
  cancel?.();
  cancel = undefined;
  if (!enabled || !changed || !old || !next || old.id === next.id) return;
  if (!isOli(old.id) && !isOli(next.id)) return;
  if (![old.id, next.id].every(id => isOli(id) || standard(id))) return;
  const stage = document.getElementById('pet-stage');
  if (!stage) return;
  const valid = () => current === generation && selection.valid() && !stage.querySelector('.pet-dragging');
  if (!valid()) return;
  const {layout, orientation, white, zh} = selection;
  void import('./scene').then(({startShift}) => {
    if (valid()) cancel = startShift(stage, {old, next, layout, orientation, white, zh}, valid);
  }).catch(() => { /* The regular renderer stays visible if the lazy module fails. */ });
}

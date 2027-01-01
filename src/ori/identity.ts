/** The IDs are assigned by the ordinary KuroCat wardrobe importer. */
export const ORI_2D = 'ori-devon-rex-2d';
export const ORI_NEW_YEAR_2D = 'ori-new-year-2d';
export const ORI_3D = 'ori-devon-rex-3d';
export const isOri2d = (id?: string | null) =>
  id === ORI_2D || id === ORI_NEW_YEAR_2D || id === 'oli-devon-rex-2d';
export const isOri3d = (id?: string | null) => id === ORI_3D || id === 'oli-devon-rex-3d';
export const isOri = (id?: string | null) => isOri2d(id) || isOri3d(id);

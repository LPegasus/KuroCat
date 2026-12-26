/** The IDs are assigned by the ordinary KuroCat wardrobe importer. */
export const OLI_2D = 'oli-devon-rex-2d';
export const OLI_3D = 'oli-devon-rex-3d';
export const isOli2d = (id?: string | null) => id === OLI_2D;
export const isOli3d = (id?: string | null) => id === OLI_3D;
export const isOli = (id?: string | null) => isOli2d(id) || isOli3d(id);

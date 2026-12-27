import { Mesh, type Object3D } from 'three';

/** The original, locally imported GLB uses the previous spelling internally.
 * Only change a loaded Ori instance. Never rewrite a user's wardrobe file. */
export function normalizeOriRig(scene: Object3D) {
  const rename = (name: string) => name.replace(/^Oli/, 'Ori');
  scene.traverse(node => {
    node.name = rename(node.name);
    if (node instanceof Mesh) {
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (material?.name) material.name = rename(material.name);
      }
    }
  });
}

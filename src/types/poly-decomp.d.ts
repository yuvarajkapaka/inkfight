/** Minimal typings for poly-decomp 0.3 (https://github.com/schteppe/poly-decomp.js). */
declare module 'poly-decomp' {
  type Vertex = [number, number];
  type Polygon = Vertex[];
  const decomp: {
    /** Optimal (slow) convex decomposition. */
    decomp(polygon: Polygon): Polygon[] | false;
    /** Fast Bayazit decomposition; polygon must be simple and counter-clockwise. */
    quickDecomp(polygon: Polygon): Polygon[];
    isSimple(polygon: Polygon): boolean;
    /** Removes points whose angle deviates less than `thresholdAngle` from a straight line; returns how many. */
    removeCollinearPoints(polygon: Polygon, thresholdAngle?: number): number;
    removeDuplicatePoints(polygon: Polygon, precision?: number): void;
    /** Makes the winding counter-clockwise (positive signed area); returns true if it reversed. */
    makeCCW(polygon: Polygon): boolean;
  };
  export default decomp;
}

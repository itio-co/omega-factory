/** "Cable assemblers (3)" -> "Cable assemblers": the count in a label always comes from the count field. */
export const stripCount = (name: string) => name.replace(/\s*\(\d+\)\s*$/, '');
export const withCount = (name: string, count?: number) =>
  count !== undefined ? stripCount(name) + ' (' + count + ')' : name;

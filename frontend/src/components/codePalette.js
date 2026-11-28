export const CODE_COLORS = Object.freeze({
  api: '#75DDD2',
  keyword: '#C792EA',
  string: '#D9BC8C',
  number: '#B5CEA8',
  comment: '#92A7B2',
});

export const CODE_COLOR_STYLES = Object.fromEntries(
  Object.entries(CODE_COLORS).map(([name, color]) => [`--code-${name}`, color]),
);

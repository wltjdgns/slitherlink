(function (root) {
  // a grid is a planar graph with unit-length edges; y grows downward
  const SHAPES = ['sq', 'hex'];
  const SHAPE_LABELS = { sq: '사각형', hex: '육각형' };
  const SIZE_STEPS = [1, 2, 3, 4];
  const SIZE_LABELS = { 1: '작음', 2: '보통', 3: '큼', 4: '아주 큼' };
  // | shape | step | dims          | cells | edges | vertices |
  // | sq    | 1..4 | 5, 7, 10, 15  | 25 / 49 / 100 / 225 | 60 / 112 / 220 / 480 | 36 / 64 / 121 / 256 |
  // | hex   | 1..4 | 5x5, 7x7, 9x11, 13x17 (cols x rows, pointy-top) | 25 / 49 / 99 / 221 | 94 / 174 / 336 / 722 | 70 / 126 / 238 / 502 |
  // hex 13x17 fits a 344x416 px board area (360x640 phone) at 14 px per edge
  const DIMS = { sq: [5, 7, 10, 15], hex: [[5, 5], [7, 7], [9, 11], [13, 17]] };

  function finish(shape, size, vertices, edges, cells, inradius) {
    const edgeCells = edges.map(() => []);
    const vertexEdges = vertices.map(() => []);
    edges.forEach(({ a, b }, e) => { vertexEdges[a].push(e); vertexEdges[b].push(e); });
    cells.forEach((c, k) => {
      for (const e of c.edges) edgeCells[e].push(k);
      c.cx = c.vertices.reduce((s, v) => s + vertices[v].x, 0) / c.vertices.length;
      c.cy = c.vertices.reduce((s, v) => s + vertices[v].y, 0) / c.vertices.length;
    });
    const xs = vertices.map(v => v.x), ys = vertices.map(v => v.y);
    const bounds = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    bounds.w = bounds.maxX - bounds.minX; bounds.h = bounds.maxY - bounds.minY;
    return { shape, size, vertices, edges, cells, edgeCells: edgeCells.map(p => [p[0], p.length > 1 ? p[1] : -1]), vertexEdges, bounds, inradius };
  }

  // keeps the original numbering: horizontal edges r * n + c, then vertical edges H + r * (n + 1) + c, dots r * (n + 1) + c
  function square(n) {
    const H = n * (n + 1);
    const dot = (r, c) => r * (n + 1) + c;
    const vertices = [], edges = [], cells = [];
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) vertices.push({ x: c, y: r });
    for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) edges.push({ a: dot(r, c), b: dot(r, c + 1) });
    for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) edges.push({ a: dot(r, c), b: dot(r + 1, c) });
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      cells.push({
        edges: [r * n + c, (r + 1) * n + c, H + r * (n + 1) + c, H + r * (n + 1) + c + 1],
        vertices: [dot(r, c), dot(r, c + 1), dot(r + 1, c + 1), dot(r + 1, c)],
      });
    }
    return finish('sq', n, vertices, edges, cells, 0.5);
  }

  // cells given as corner points in cyclic order; shared corners and sides are merged
  function assemble(shape, size, polys, inradius) {
    const vertices = [], edges = [], vIndex = new Map(), eIndex = new Map();
    const vert = (x, y) => {
      const key = Math.round(x * 1000) + ',' + Math.round(y * 1000);
      if (!vIndex.has(key)) { vIndex.set(key, vertices.length); vertices.push({ x, y }); }
      return vIndex.get(key);
    };
    const edge = (a, b) => {
      const key = Math.min(a, b) + ',' + Math.max(a, b);
      if (!eIndex.has(key)) { eIndex.set(key, edges.length); edges.push({ a, b }); }
      return eIndex.get(key);
    };
    const cells = polys.map(pts => {
      const vs = pts.map(([x, y]) => vert(x, y));
      return { vertices: vs, edges: vs.map((v, i) => edge(v, vs[(i + 1) % vs.length])) };
    });
    return finish(shape, size, vertices, edges, cells, inradius);
  }

  // pointy-top honeycomb, cols x rows, odd rows shifted half a cell right
  function hex(cols, rows) {
    const s3 = Math.sqrt(3);
    const polys = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = s3 * (c + 0.5 * (r & 1)), y = 1.5 * r;
      polys.push([-90, -30, 30, 90, 150, 210].map(a => [x + Math.cos(a * Math.PI / 180), y + Math.sin(a * Math.PI / 180)]));
    }
    return assemble('hex', [cols, rows], polys, s3 / 2);
  }

  const cache = {};
  function build(shape, size) {
    const key = shape + '-' + size;
    if (cache[key]) return cache[key];
    if (!SHAPES.includes(shape) || !SIZE_STEPS.includes(size)) throw new Error('bad shape or size: ' + shape + ' ' + size);
    const d = DIMS[shape][size - 1];
    const g = shape === 'sq' ? square(d) : hex(d[0], d[1]);
    g.size = size;
    g.key = key;
    return (cache[key] = g);
  }

  const api = { SHAPES, SHAPE_LABELS, SIZE_STEPS, SIZE_LABELS, DIMS, square, hex, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SlitherGrids = api;
})(typeof window !== 'undefined' ? window : globalThis);

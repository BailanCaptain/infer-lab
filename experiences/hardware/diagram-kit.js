const NS = 'http://www.w3.org/2000/svg';
const palette = {
  jade: '#86aa99',
  gold: '#c5b98b',
  violet: '#ada1bd',
  copper: '#c6a58b',
  paper: '#eeeadd',
  sage: '#a7b898',
};

function el(tag, attrs = {}) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function text(parent, x, y, value, size = 11) {
  const t = el('text', {
    x,
    y,
    'text-anchor': 'middle',
    'dominant-baseline': 'middle',
    'font-size': size,
    fill: '#41564a',
  });
  t.textContent = value;
  parent.append(t);
}

export function drawDiagram(host, { title, note, nodes, edges = [], height = 270, selected, onPick }) {
  if (!host) return;
  const enlarged = host.classList.contains('diagram-expanded');
  host.replaceChildren();

  const heading = document.createElement('div');
  heading.className = 'diagram-heading';
  const headingText = document.createElement('span');
  headingText.textContent = title;
  const enlarge = document.createElement('button');
  enlarge.type = 'button';
  enlarge.textContent = enlarged ? '收起' : '放大';
  enlarge.setAttribute('aria-label', enlarged ? '收起2D图解' : '放大2D图解');
  enlarge.onclick = () => {
    host.classList.toggle('diagram-expanded');
    const on = host.classList.contains('diagram-expanded');
    enlarge.textContent = on ? '收起' : '放大';
    enlarge.setAttribute('aria-label', on ? '收起2D图解' : '放大2D图解');
  };
  heading.append(headingText, enlarge);
  host.append(heading);

  const svg = el('svg', { viewBox: `0 0 300 ${height}`, role: 'group', 'aria-label': title });
  const defs = el('defs');
  const marker = el('marker', {
    id: 'diagram-arrow',
    viewBox: '0 0 8 8',
    refX: 7,
    refY: 4,
    markerWidth: 5,
    markerHeight: 5,
    orient: 'auto-start-reverse',
  });
  marker.append(el('path', { d: 'M0 0L8 4L0 8Z', fill: '#95a08b' }));
  defs.append(marker);
  svg.append(defs);

  const by = new Map(nodes.map((n) => [n.id, n]));
  const details = [];
  for (const edge of edges) {
    const a = by.get(edge[0]);
    const b = by.get(edge[1]);
    if (!a || !b) continue;
    let x1 = a.x;
    let y1 = a.y + (a.h || 34) / 2;
    let x2 = b.x;
    let y2 = b.y - (b.h || 34) / 2;
    if (Math.abs(a.y - b.y) < 12) {
      x1 = a.x + Math.sign(b.x - a.x) * (a.w || 106) / 2;
      x2 = b.x - Math.sign(b.x - a.x) * (b.w || 106) / 2;
      y1 = a.y;
      y2 = b.y;
    }
    const path = el('path', {
      d: edge[2] || `M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}`,
      fill: 'none',
      stroke: '#95a08b',
      'stroke-width': 1.3,
      'marker-end': 'url(#diagram-arrow)',
    });
    svg.append(path);
  }

  const measure = (s) => [...s].reduce((sum, c) => sum + (/[\u3400-\u9fff]/.test(c) ? 1 : 0.56), 0);
  for (const n of nodes) {
    const g = el('g', {
      class: 'diagram-node',
      role: 'button',
      tabindex: 0,
      'aria-label': n.label,
      'data-diagram-id': n.id,
    });
    const w = n.w || 106;
    const h = n.h || 34;
    const isSel = n.id === selected?.id;
    g.append(
      el('rect', {
        x: n.x - w / 2,
        y: n.y - h / 2,
        width: w,
        height: h,
        rx: n.type === 'operator' ? h / 2 : 4,
        fill: palette[n.role] || palette.paper,
        'fill-opacity': isSel ? 1 : 0.52,
        stroke: isSel ? '#a9553e' : '#aab4a0',
        'stroke-width': isSel ? 2 : 1,
      }),
    );
    if (n.type === 'matrix') {
      for (let i = 1; i < 5; i += 1) {
        g.append(
          el('line', {
            x1: n.x - w / 2 + (i * w) / 5,
            x2: n.x - w / 2 + (i * w) / 5,
            y1: n.y - h / 2,
            y2: n.y + h / 2,
            stroke: '#99a995',
            'stroke-width': 0.45,
          }),
        );
      }
    }
    const subFits = Boolean(n.sub && measure(n.sub) * 11 < w - 10);
    if (n.sub && !subFits) details.push(n);
    text(g, n.x, n.y - (subFits ? 6 : 0), n.label, n.size || Math.min(14, (w - 10) / measure(n.label)));
    if (subFits) text(g, n.x, n.y + 11, n.sub, 11);
    g.addEventListener('click', () => {
      host.classList.remove('diagram-expanded');
      onPick(n.id);
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        host.classList.remove('diagram-expanded');
        onPick(n.id);
      }
    });
    svg.append(g);
  }

  host.append(svg);
  if (details.length) {
    const list = document.createElement('div');
    list.className = 'diagram-key';
    for (const n of details) {
      const row = document.createElement('p');
      const name = document.createElement('b');
      name.textContent = `${n.label}：`;
      row.append(name, document.createTextNode(n.sub));
      list.append(row);
    }
    host.append(list);
  }
  const p = document.createElement('p');
  p.className = 'diagram-note';
  p.textContent = note;
  host.append(p);
}

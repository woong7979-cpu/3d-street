// 지도 자료(regions/<id>/core.json)가 없을 때 쓰는 임시 거리. 실제 지형이 아님.
// OpenStreetMap JSON과 같은 형태로 만들어 같은 변환 코드를 거치게 한다.
export function sampleData(lat0, lon0) {
  const elements = [];
  let id = 1;
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), kz = 110574;
  const node = (x, z) => {
    elements.push({ type: 'node', id, lat: lat0 - z / kz, lon: lon0 + x / kx });
    return id++;
  };
  const way = (pts, tags, closed) => {
    const nodes = pts.map(([x, z]) => node(x, z));
    if (closed) nodes.push(nodes[0]);
    elements.push({ type: 'way', id: id++, nodes, tags });
  };
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  way([[-420, 30], [-200, 8], [0, 0], [210, -6], [420, -30]], { highway: 'primary', name: 'sample main' });
  for (const x of [-300, -150, 80, 260]) way([[x, -200], [x + 12, 200]], { highway: 'residential' });

  const mainZ = x => x < -200 ? 8 - (x + 200) * 0.1 : x < 0 ? -x * 0.04 : x < 210 ? -x * 0.029 : -6 - (x - 210) * 0.114;
  const crosses = [-294, -144, 86, 266];
  for (let row = -3; row <= 2; row++) {
    for (let x = -400; x < 400;) {
      const w = 7 + rnd() * 9, d = 12 + rnd() * 9;
      if (!crosses.some(c => x + w > c - 12 && x < c + 12)) {
        const side = row < 0 ? -1 : 1;
        const k = row < 0 ? -row - 1 : row;
        const z = mainZ(x + w / 2) + side * (11 + k * 27 + d / 2);
        way([[x, z - d / 2], [x + w, z - d / 2], [x + w, z + d / 2], [x, z + d / 2]],
          { building: 'yes', 'building:levels': String(2 + Math.floor(rnd() * (k ? 5 : 3))) }, true);
      }
      x += w + 0.6;
    }
  }
  return { elements };
}

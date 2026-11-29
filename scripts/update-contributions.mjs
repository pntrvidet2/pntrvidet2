import { readFile, writeFile } from "node:fs/promises";

const endpoint = "https://github.com/users/pntrvidet2/contributions";
const assets = new URL("../assets/", import.meta.url);
const htmlFile = process.argv[2];
const html = htmlFile
  ? await readFile(htmlFile, "utf8")
  : await fetch(endpoint, {
      headers: { "Accept-Language": "en-US" },
      signal: AbortSignal.timeout(20000),
    }).then((response) => {
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      return response.text();
    });

const tooltips = new Map();
for (const [, id, value] of html.matchAll(
  /<tool-tip\b[^>]*\bfor="(contribution-day-component-[^"]+)"[^>]*>\s*(No|[\d,]+) contributions? on\b/gi
)) {
  tooltips.set(id, value.toLowerCase() === "no" ? 0 : Number(value.replaceAll(",", "")));
}

const days = [];
for (const [cell] of html.matchAll(/<td\b[^>]*\bclass="[^"]*\bContributionCalendar-day\b[^"]*"[^>]*>/g)) {
  const date = cell.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
  const id = cell.match(/\bid="(contribution-day-component-[^"]+)"/)?.[1];
  const level = cell.match(/data-level="([0-4])"/)?.[1];
  if (!date && !id && level === undefined) continue;
  if (!date || !tooltips.has(id) || level === undefined) {
    throw new Error(`GitHub contribution day has unexpected markup: ${date ?? id}`);
  }
  days.push([date, tooltips.get(id), Number(level)]);
}
days.sort(([first], [second]) => first.localeCompare(second));

const dayMilliseconds = 86400000;
if (days.length < 360 || days.length > 367 || days.some(([date], index) =>
  index > 0 && Date.parse(date) - Date.parse(days[index - 1][0]) !== dayMilliseconds
)) {
  throw new Error(`Expected a contiguous year of contributions, received ${days.length} days`);
}

const total = days.reduce((sum, [, count]) => sum + count, 0);
const endDate = days.at(-1)[0].split("-").reverse().join("/");
const firstDay = new Date(days[0][0]).getUTCDay();
const weeks = Math.ceil((firstDay + days.length) / 7);
const tile = 17;
const gridLeft = 25;
const gridTop = 91;
const duration = 16000;
// Milliseconds after impact, horizontal and vertical movement in sprite widths, rotation.
const stumble = [
  [0, 0, 0, 0],
  [120, 0.10, -0.10, 27],
  [340, 0.30, 0.16, 96],
  [710, 0.30, 0.16, 96],
  [950, 0.25, -0.11, -12],
  [1080, 0.34, 0, 0],
];
const position = (index) => ({
  column: Math.floor((index + firstDay) / 7),
  row: (index + firstDay) % 7,
});

// Pick one active day per span so the path covers the calendar.
const targets = Array(7).fill(-1);
days.forEach(([, count], index) => {
  if (!count) return;
  const { column } = position(index);
  const span = Math.floor(column * targets.length / weeks);
  const current = targets[span];
  if (current === -1 || count > days[current][1]) targets[span] = index;
});
const activeTargets = targets.filter((index) => index !== -1);
const stops = activeTargets.map((index, order) => ({
  index,
  at: Number(((order + 0.7) / (activeTargets.length + 0.65)).toFixed(4)),
}));
const hits = new Map(stops.map(({ index, at }) => [index, at]));
const colors = ["#f8eaf0", "#f8c3d7", "#ee8ab1", "#d95791", "#a9346b"];
const rects = [];
const months = [];
let previousMonthColumn = -4;

days.forEach(([date, count, level], index) => {
  const { column, row } = position(index);
  const x = gridLeft + column * tile;
  const y = gridTop + row * tile;
  const hit = hits.has(index) ? ` class="kitty-target" style="--hit-delay:${hits.get(index) * duration}ms"` : "";
  rects.push(`  <rect x="${x}" y="${y}" width="13" height="13" rx="3" fill="${colors[level]}"${hit}><title>${date}: ${count}</title></rect>`);
  const dayOfMonth = Number(date.slice(-2));
  const showMonth = dayOfMonth === 1 || (index === 0 && dayOfMonth <= 7);
  if (showMonth && column - previousMonthColumn >= 3 && column < 51) {
    months.push(`    <text x="${x}" y="81">T${Number(date.slice(5, 7))}</text>`);
    previousMonthColumn = column;
  }
});

const legend = colors.map((color, index) =>
  `  <rect x="${792 + index * 16}" y="222" width="12" height="12" rx="3" fill="${color}"/>`
);
let kitty = "";
let kittyStyles = "";
if (stops.length) {
  const sprite = await readFile(new URL("kitty-sticker.webp", assets));
  const art = `data:image/webp;base64,${sprite.toString("base64")}`;
  const firstY = gridTop + position(stops[0].index).row * tile + 6.5;
  const lastY = gridTop + position(stops.at(-1).index).row * tile + 6.5;
  const size = 36;
  const frame = (at, x, y, angle = 0) =>
    `      ${(at * 100).toFixed(3)}% { transform: translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle}deg); }`;
  const path = stops.flatMap(({ index, at }) => {
    const { column, row } = position(index);
    const x = gridLeft + column * tile + 6.5;
    const y = gridTop + row * tile + 6.5;
    return stumble.map(([delay, dx, dy, angle]) => frame(at + delay / duration, x + size * dx, y + size * dy, angle));
  });
  kittyStyles = `  <style>
    .kitty-runner { display: none; pointer-events: none; }
    @media (prefers-reduced-motion: no-preference) {
      .kitty-runner { display: inline; animation: kitty-path ${duration}ms linear infinite, kitty-fade ${duration}ms linear infinite; }
      .kitty-target { transform-box: fill-box; transform-origin: center; animation: kitty-hit ${duration}ms var(--hit-delay) linear infinite; }
    }
    @keyframes kitty-path {
${[frame(0, gridLeft, firstY), ...path, frame(1, gridLeft + weeks * tile - 4, lastY)].join("\n")}
    }
    @keyframes kitty-fade {
      0%, 100% { opacity: 0; }
      4%, 96% { opacity: 1; }
    }
    @keyframes kitty-hit {
      0%, 3.6%, 100% { transform: scale(1); stroke: #a9346b; stroke-opacity: 0; }
      1.1% { transform: scale(1.16, .84); stroke: #a9346b; stroke-opacity: .85; }
    }
  </style>\n`;
  kitty = `  <g class="kitty-runner" aria-hidden="true">
    <image x="-18" y="-31" width="${size}" height="${size}" href="${art}"/>
  </g>\n`;
}
const chart = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 950 258" width="950" height="258" role="img" aria-labelledby="title">
  <title id="title">${total} lượt đóng góp GitHub trong 12 tháng, đến ${endDate}</title>
${kittyStyles}  <rect x="1" y="1" width="948" height="256" rx="22" fill="#fffbfd" stroke="#f0d6e0" stroke-width="2"/>
  <g font-family="system-ui, sans-serif" fill="#795364" font-size="13">
    <text x="25" y="39" font-size="23" font-weight="700" fill="#462236">Đóng góp GitHub</text>
    <text x="25" y="60">${total.toLocaleString("vi-VN")} lượt đóng góp trong 12 tháng</text>
${months.join("\n")}
    <text x="25" y="233">Dữ liệu đến ${endDate}</text>
    <text x="773" y="233">Ít</text>
    <text x="878" y="233">Nhiều</text>
  </g>
${rects.join("\n")}
${legend.join("\n")}
${kitty}</svg>
`;

await Promise.all([
  writeFile(new URL("contributions.js", assets), `window.profileContributions = ${JSON.stringify({ total, days, kitty: { duration, stops, stumble } })};\n`),
  writeFile(new URL("contributions.svg", assets), chart),
]);
console.log(`Saved ${days.length} days, ${total} contributions, through ${days.at(-1)[0]}.`);

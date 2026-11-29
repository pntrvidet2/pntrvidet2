const themes = document.querySelectorAll('input[name="theme"]');

try {
  const saved = localStorage.getItem("profile-theme");
  const theme = Array.from(themes).find((option) => option.value === saved);
  if (theme) {
    theme.checked = true;
    document.documentElement.dataset.theme = theme.value;
  }
} catch {
  // Theme selection still works when browser storage is unavailable.
}

for (const theme of themes) {
  theme.addEventListener("change", () => {
    document.documentElement.dataset.theme = theme.value;
    try {
      localStorage.setItem("profile-theme", theme.value);
    } catch {
      // The selected palette remains active for the current page.
    }
  });
}

const calendar = document.querySelector("#calendar");
const summary = document.querySelector("#contribution-summary");
const contributions = window.profileContributions;

function animateCalendarKitty(grid, buttons, { duration, stops, stumble }) {
  const sprite = document.querySelector("#kitty-mini");
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  let animations = [];

  function placeKitty() {
    const elapsed = animations[0]?.currentTime ?? 0;
    animations.forEach((animation) => animation.cancel());
    animations = [];
    sprite.hidden = !motion.matches;
    if (sprite.hidden) return;

    const points = stops.map(({ index, at }) => {
      const button = buttons[index];
      return {
        offset: at,
        x: button.offsetLeft + button.offsetWidth / 2,
        y: button.offsetTop + button.offsetHeight / 2,
      };
    });
    const size = sprite.offsetWidth;
    const path = [
      { offset: 0, x: 0, y: points[0].y, angle: 0 },
      ...points.flatMap(({ offset, x, y }) => stumble.map(([delay, dx, dy, angle]) => ({
        offset: offset + delay / duration,
        x: x + size * dx,
        y: y + size * dy,
        angle,
      }))),
      { offset: 1, x: grid.clientWidth, y: points.at(-1).y, angle: 0 },
    ];
    const options = { duration, iterations: Infinity };
    const run = sprite.animate(path.map(({ offset, x, y, angle }) => ({
      offset,
      transform: `translate(${x}px, ${y}px) rotate(${angle}deg)`,
    })), options);
    const fade = sprite.animate([
      { opacity: 0 }, { offset: 0.04, opacity: 1 }, { offset: 0.96, opacity: 1 }, { opacity: 0 },
    ], options);
    const clear = { transform: "scale(1)", boxShadow: "0 0 0 0 transparent" };
    const hits = stops.map(({ index, at }) => buttons[index].animate([
      { ...clear },
      { offset: 0.011, transform: "scale(1.16, .84)", boxShadow: "0 0 0 2px var(--accent)" },
      { offset: 0.036, ...clear },
      { ...clear },
    ], { ...options, delay: at * duration }));
    animations = [run, fade, ...hits];
    const start = document.timeline.currentTime - elapsed;
    animations.forEach((animation) => { animation.startTime = start; });
  }

  new ResizeObserver(placeKitty).observe(grid);
  motion.addEventListener("change", placeKitty);
}

if (contributions?.days.length) {
  const months = document.querySelector("#months");
  const days = document.querySelector("#days");
  const detail = document.querySelector("#day-detail");
  const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "UTC" });
  const numberFormat = new Intl.NumberFormat("vi-VN");
  const firstDay = new Date(contributions.days[0][0]).getUTCDay();
  const weeks = Math.ceil((firstDay + contributions.days.length) / 7);
  const lastIndex = contributions.days.length - 1;
  const buttons = [];
  let focusedIndex = lastIndex;
  let previousMonthColumn = -4;

  calendar.style.setProperty("--weeks", weeks);
  summary.textContent = `${numberFormat.format(contributions.total)} lượt đóng góp trong 12 tháng`;
  document.querySelector("#snapshot").textContent =
    `Dữ liệu đến ${dateFormat.format(new Date(contributions.days[lastIndex][0]))}`;
  detail.textContent = "Chọn một ô để xem hoạt động trong ngày.";

  for (let i = 0; i < firstDay; i++) {
    const spacer = document.createElement("span");
    spacer.className = "day";
    spacer.setAttribute("aria-hidden", "true");
    days.append(spacer);
  }

  contributions.days.forEach(([date, count, level], index) => {
    const day = new Date(date);
    const column = Math.floor((index + firstDay) / 7) + 1;
    const label = `${dateFormat.format(day)} · ${numberFormat.format(count)} lượt đóng góp`;
    const showMonth = day.getUTCDate() === 1 || (index === 0 && day.getUTCDate() <= 7);
    if (showMonth && column - previousMonthColumn >= 3 && column < weeks - 1) {
      const month = document.createElement("span");
      month.style.gridColumn = column;
      month.textContent = `T${day.getUTCMonth() + 1}`;
      months.append(month);
      previousMonthColumn = column;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = `day level-${level}`;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.tabIndex = index === lastIndex ? 0 : -1;
    button.addEventListener("focus", () => {
      buttons[focusedIndex].tabIndex = -1;
      focusedIndex = index;
      button.tabIndex = 0;
      detail.textContent = label;
    });
    button.addEventListener("click", () => {
      button.focus();
      detail.textContent = label;
    });
    button.addEventListener("pointerenter", () => {
      detail.textContent = label;
    });
    buttons.push(button);
    days.append(button);
  });

  days.addEventListener("keydown", (event) => {
    const offsets = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const nextIndex = Math.max(0, Math.min(lastIndex, focusedIndex + offsets[event.key]));
    buttons[nextIndex].focus();
  });

  calendar.hidden = false;
  if (contributions.kitty?.stops.length) {
    animateCalendarKitty(days.parentElement, buttons, contributions.kitty);
  }
} else {
  summary.textContent = "Xem lịch đóng góp trực tiếp trên GitHub.";
  document.querySelector(".activity-footer").hidden = true;
}

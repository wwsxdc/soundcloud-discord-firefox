"use strict";
const statusLine = document.querySelector("#status");
const toggle = document.querySelector("#toggle");
const states = {
  off: "Показ выключен. Включить для этой вкладки?",
  connecting: "Проверяю плеер SoundCloud…",
  wait: "Показ включён. Жду воспроизведения доступного трека со звуком.",
  on: "Discord принял статус. Кто его увидит, зависит от настроек активности.",
  discord: "Жду подтверждения от Discord. Проверьте, что приложение Discord запущено и вы вошли в аккаунт.",
  rejected: "Discord отклонил статус. Проверьте Application ID и настройки активности.",
  host: "Нет связи с локальным помощником. Проверьте его установку и включите показ снова.",
  reload: "Нет связи с плеером. Обновите вкладку SoundCloud и включите показ снова."
};

let busy = false;
async function update(command = "status") {
  if (busy) return;
  busy = true;
  try {
    const {status, sharing, available} = await browser.runtime.sendMessage(command);
    statusLine.textContent = !sharing && !available
      ? "Откройте soundcloud.com в обычной вкладке и разрешите расширению доступ к сайту."
      : states[status];
    toggle.dataset.sharing = String(sharing);
    toggle.disabled = !sharing && !available;
    toggle.textContent = sharing ? "Остановить показ" : "Показывать в Discord";
  } catch {
    statusLine.textContent = "Не удалось связаться с расширением. Откройте его снова.";
    toggle.disabled = true;
  } finally { busy = false; }
}

toggle.addEventListener("click", () => update(toggle.dataset.sharing === "true" ? "stop" : "start"));
update();
setInterval(() => update(), 1000);

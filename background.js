const RULES_URL = 'https://raw.githubusercontent.com/Wu-Adam1234/cookie-killer-rules/main/rules.json';
const ALARM_NAME = 'cck_rules_refresh';

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 360 });
  fetchRemoteRules(); // fetch immediately on install
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM_NAME) fetchRemoteRules();
});

async function fetchRemoteRules() {
  try {
    const res = await fetch(RULES_URL);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.rules || !Array.isArray(data.rules)) return;
    chrome.storage.local.set({
      rules_remote: data,
      rules_remote_ts: Date.now(),
    });
  } catch (_) {}
}

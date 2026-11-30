// Korean display names are not player identity evidence.
// Reuse vetted components only when their readings are unambiguous.
export function koreanName(value) {
  const v = String(value ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
  return v.length <= 100 && /^[가-힣]+(?:[ -][가-힣]+)*$/u.test(v) ? v : "";
}
function words(value) {
  const v = String(value ?? "").normalize("NFC").trim().toUpperCase();
  return /^[A-Z]+(?: [A-Z]+)*$/.test(v) ? v.split(" ") : [];
}
export function buildComponentIndex(directory) {
  const result = new Map();
  for (const [key, player] of Object.entries(directory ?? {})) {
    if (player?.nameKoSource === "dictionary-components") continue;
    const en = words(player?.nameEn || key);
    const ko = koreanName(player?.nameKo).split(" ");
    if (!en.length || en.length !== ko.length || en.length < 2 || ko.some(x => !x)) continue;
    en.forEach((word, i) => {
      const readings = result.get(word) ?? new Set();
      readings.add(ko[i]); result.set(word, readings);
    });
  }
  return result;
}
export function composeKoreanName(name, index) {
  const en = words(name);
  if (en.length < 2) return "";
  const ko = en.map(word => {
    const readings = index.get(word);
    return readings?.size === 1 ? [...readings][0] : "";
  });
  return ko.every(Boolean) ? ko.join(" ") : "";
}
export function planKoreanNames(goals, directory, resolve) {
  const groups = new Map();
  const index = buildComponentIndex(directory);
  for (const goal of goals) {
    const player = resolve(goal.name);
    const key = player.key.toUpperCase();
    if (!key || player.nameKo || Object.hasOwn(directory, key)) continue;
    const group = groups.get(key) ?? { player, readings: new Set(), invalid: false };
    const supplied = String(goal.nameKo ?? "").trim();
    if (supplied) {
      const ko = koreanName(supplied);
      if (ko) group.readings.add(ko); else group.invalid = true;
    }
    groups.set(key, group);
  }
  const updates = new Map(), unresolved = [];
  for (const [key, group] of groups) {
    if (group.invalid || group.readings.size > 1) { unresolved.push(key); continue; }
    const explicit = [...group.readings][0];
    const nameKo = explicit || composeKoreanName(group.player.nameEn, index);
    if (!nameKo) { unresolved.push(key); continue; }
    updates.set(key, {nameKo, nameEn: group.player.nameEn, ...(explicit ? {} : {nameKoSource:"dictionary-components"})});
  }
  return {updates, unresolved};
}

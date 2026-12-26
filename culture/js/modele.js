// Culture — tri, filtres et recherche (fonctions pures, testées sur des fiches fictives).

export const echapper = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Sans accents ni majuscules, caractère pour caractère : les positions restent celles de l'original.
export const plat = s => Array.from(String(s ?? ""), c => {
  if (c === "’") return "'";
  const b = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return b.length === c.length ? b : c;
}).join("");

// Première position de q au début d'un mot, ou -1.
export function debutDeMot(texte, q) {
  let i = -1;
  while ((i = texte.indexOf(q, i + 1)) >= 0) if (!i || !/[a-z0-9]/.test(texte[i - 1])) return i;
  return -1;
}

export const texteDe = f => (f.texte || []).map(p => typeof p === "string" ? p
  : p.v ? p.v.join(" ") : (p.f || []).map(x => x.c).join(" ")).concat(f.comp || "").join(" ");

// Les plus récentes d'abord ; à date égale, ordre stable par identifiant.
export const trier = fiches => [...fiches].sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.id.localeCompare(b.id));

export function filtrer(fiches, filtre, moi) {
  if (filtre === "nonlu") return fiches.filter(f => !moi.lus[f.id]);
  if (filtre === "fav") return fiches.filter(f => moi.coeurs[f.id]);
  return fiches;
}

// Résultats : d'abord le titre, l'artiste ou le lieu, puis le texte avec un extrait en trois morceaux.
export function chercher(fiches, saisie) {
  const q = plat(saisie.trim());
  if (!q) return [];
  const tete = [], corps = [];
  for (const f of fiches) {
    if (debutDeMot(plat([f.titre, f.artiste, f.lieu].join(" ")), q) >= 0) { tete.push({ fiche: f }); continue; }
    const t = texteDe(f), i = debutDeMot(plat(t), q);
    if (i < 0) continue;
    const d = t.lastIndexOf(" ", Math.max(0, i - 28)) + 1;
    corps.push({ fiche: f, extrait: [(d ? "… " : "") + t.slice(d, i), t.slice(i, i + q.length), t.slice(i + q.length, i + q.length + 36) + " …"] });
  }
  return [...tete, ...corps];
}

// Artistes sans doublon, classés par dernier mot du nom.
export const artistes = fiches => [...new Set(fiches.map(f => f.artiste).filter(Boolean))]
  .sort((a, b) => a.split(" ").pop().localeCompare(b.split(" ").pop(), "fr"));

// Fiche à proposer ensuite : la première non lue, sinon la suivante de la liste.
export function suivante(fiches, id, moi) {
  const i = fiches.findIndex(f => f.id === id);
  return fiches.find(f => f.id !== id && !moi.lus[f.id]) || (fiches.length > 1 ? fiches[(i + 1) % fiches.length] : null);
}

export function dateLongue(iso) {
  const [a, m, j] = String(iso || "").split("-").map(Number);
  if (!a || !m || !j) return "";
  return new Date(Date.UTC(a, m - 1, j)).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
}

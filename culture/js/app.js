// Culture — app de lecture : fiches sur des œuvres, lues dans Firestore.
// Données : « vision/culture » (lecteurs), « …/fiches/{id} » (texte), « …/vignettes/{id} » et
// « …/images/{id} » (chargées à la demande), « …/lecteurs/{cle} » (lus et cœurs de chacun).
import { echapper as x, trier, filtrer, chercher, artistes, suivante, dateLongue } from "./modele.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
const FIREBASE = {
  apiKey: "AIzaSyC7sZDCVP-r34T33L6nEwWzibsrXnxletA",
  authDomain: "diversif-bebe.firebaseapp.com",
  projectId: "diversif-bebe"
};
const $ = id => document.getElementById(id), racine = document.documentElement;
const svg = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const DENTS = Array.from({ length: 8 }, (_, i) => [[-.27, 6.9], [-.17, 9.3], [.17, 9.3], [.27, 6.9]].map(([d, r]) =>
  (12 + r * Math.sin(i * Math.PI / 4 + d)).toFixed(2) + " " + (12 - r * Math.cos(i * Math.PI / 4 + d)).toFixed(2)).join("L")).join("L");
const LOUPE = svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>');
const ENGRENAGE = svg(`<path d="M${DENTS}z"/><circle cx="12" cy="12" r="2.9"/>`);
const COEUR = '<svg class="h" viewBox="0 0 24 24"><path d="M12 20s-7.500-4.600-7.500-10.200A4.200 4.200 0 0 1 12 7.200a4.200 4.200 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/></svg>';
$("outils").innerHTML = `<button class="ic" id="loupe" aria-label="Rechercher">${LOUPE}</button><button class="ic" data-reglages aria-label="Réglages">${ENGRENAGE}</button>`;

/* ---------- Réglages de cet appareil ---------- */
let R = { police: "serif", taille: 1, mode: "auto", lecteur: "" };
try { R = { ...R, ...JSON.parse(localStorage.getItem("culture-reglages") || "{}") }; } catch (e) { /* stockage refusé */ }
function regler(cle, v) {
  R[cle] = v;
  try { localStorage.setItem("culture-reglages", JSON.stringify(R)); } catch (e) { /* vaut jusqu'à la fermeture */ }
  aspect();
}
function aspect() {
  racine.style.setProperty("--read", R.police === "serif" ? "Literata,Georgia,serif" : "var(--ui)");
  racine.style.setProperty("--size", [17, 19, 21, 24][R.taille] + "px");
  if (R.mode === "auto") delete racine.dataset.theme; else racine.dataset.theme = R.mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
    const sombre = R.mode === "auto" ? m.media.includes("dark") : R.mode === "dark";
    m.content = sombre ? "#000000" : "#ffffff";
  });
}
aspect();

/* ---------- Firebase ---------- */
let F = null, db = null, auth = null, arrets = [];
let fiches = [], lecteurs = [], moi = { lus: {}, coeurs: {} };
let pret = false, filtre = "tout", defil = 0, interne = false;
const chemin = (...p) => F.doc(db, "vision", "culture", ...p);
const montrer = id => { for (const s of ["etat", "seuil", "accueil", "cherche", "fiche"]) $(s).hidden = s !== id; };
const dire = t => { $("etat").textContent = t; montrer("etat"); };
const alerte = t => { $("alerte").textContent = t; $("alerte").hidden = !t; };

async function demarrer() {
  try {
    const [app, fs, au] = await Promise.all(["app", "firestore", "auth"].map(m => import(SDK + "firebase-" + m + ".js")));
    const fb = app.initializeApp(FIREBASE);
    F = { ...fs, ...au };
    // Copie locale des fiches : relecture immédiate, et possible sans réseau (dans un musée, par exemple).
    try { db = fs.initializeFirestore(fb, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch (e) { db = fs.getFirestore(fb); }
    auth = au.getAuth(fb);
  } catch (e) { dire("Pas de connexion. Rouvre l’app quand le réseau est revenu."); return; }
  F.onAuthStateChanged(auth, u => { arrets.forEach(f => f()); arrets = []; pret = false; if (u) charger(); else connexion(); });
}

const ERREURS = {
  "auth/invalid-credential": "E-mail ou mot de passe incorrect.", "auth/wrong-password": "E-mail ou mot de passe incorrect.",
  "auth/user-not-found": "E-mail ou mot de passe incorrect.", "auth/invalid-email": "Adresse e-mail invalide.",
  "auth/too-many-requests": "Trop d’essais. Réessaie dans quelques minutes.", "auth/network-request-failed": "Pas de réseau."
};
function connexion() {
  $("seuil").innerHTML = `<h1>Culture</h1><p>Connecte-toi avec le compte famille, une seule fois sur cet appareil.</p><form id="cx" novalidate>
    <label>E-mail<input type="email" id="cx-email" autocomplete="username" autocapitalize="off" required></label>
    <label>Mot de passe<input type="password" id="cx-mdp" autocomplete="current-password" required></label>
    <button class="plein" id="cx-ok">Se connecter</button><p class="erreur" id="cx-erreur" role="alert"></p></form>`;
  montrer("seuil");
  $("cx").onsubmit = async e => {
    e.preventDefault(); $("cx-ok").disabled = true; $("cx-erreur").textContent = "";
    try { await F.signInWithEmailAndPassword(auth, $("cx-email").value.trim(), $("cx-mdp").value); }
    catch (err) { $("cx-erreur").textContent = ERREURS[err.code] || "Connexion impossible (" + (err.code || "erreur") + ")."; $("cx-ok").disabled = false; }
  };
}

function charger() {
  dire("Ouverture…");
  const panne = e => { if (pret) alerte("Les nouvelles fiches n’arrivent plus. Ferme puis rouvre l’app."); else dire("Lecture impossible (" + (e.code || e.name) + ")."); };
  let ok1 = false, ok2 = false;
  const suite = () => { if (ok1 && ok2) choisirLecteur(); };
  // Un cache vide ne vaut pas « aucune fiche » : on attend alors la réponse du serveur.
  arrets.push(F.onSnapshot(chemin(), s => {
    if (!s.exists() && s.metadata.fromCache) return;
    lecteurs = (s.exists() && s.data().lecteurs) || []; if (!ok1) { ok1 = true; suite(); }
  }, panne));
  arrets.push(F.onSnapshot(F.collection(db, "vision", "culture", "fiches"), s => {
    if (s.empty && s.metadata.fromCache) return;
    fiches = trier(s.docs.map(d => ({ ...d.data(), id: d.id })));
    if (!ok2) { ok2 = true; suite(); } else if (pret && !$("accueil").hidden) accueil();
  }, panne));
  setTimeout(() => { if (!pret && !$("etat").hidden) $("etat").textContent = "Le réseau est lent, l’app attend les fiches…"; }, 8000);
}

let arretMoi = null;
function choisirLecteur() {
  if (lecteurs.length && !lecteurs.some(l => l.cle === R.lecteur)) {
    $("seuil").innerHTML = `<h1>Qui lit ?</h1><p>Chacun garde ses fiches lues et ses favoris. Tu pourras changer dans les réglages.</p>` +
      lecteurs.map(l => `<button class="plein" data-lecteur="${x(l.cle)}">${x(l.nom)}</button>`).join("");
    montrer("seuil"); return;
  }
  suivreLecteur();
}
function suivreLecteur() {
  if (arretMoi) arretMoi();
  let premier = true;
  arretMoi = F.onSnapshot(chemin("lecteurs", R.lecteur || "commun"), s => {
    if (!s.exists() && s.metadata.fromCache && navigator.onLine) return;
    const d = s.exists() ? s.data() : {};
    moi = { lus: d.lus || {}, coeurs: d.coeurs || {} };
    if (premier) { premier = false; pret = true; route(); }
    else if (!$("accueil").hidden) accueil();
  }, () => alerte("Tes lectures et tes favoris ne s’enregistrent plus. Ferme puis rouvre l’app."));
  arrets.push(() => { if (arretMoi) arretMoi(); arretMoi = null; });
}
function noter(champ, id, oui) {
  if (oui) moi[champ][id] = true; else delete moi[champ][id];
  F.setDoc(chemin("lecteurs", R.lecteur || "commun"), { [champ]: { [id]: oui ? true : F.deleteField() } }, { merge: true })
    .catch(() => alerte("Le dernier changement n’a pas été enregistré."));
}

/* ---------- Images : copie locale d'abord, serveur sinon ---------- */
const memoire = new Map();
function image(sorte, id) {
  const cle = sorte + "/" + id;
  if (!memoire.has(cle)) memoire.set(cle, (async () => {
    const r = chemin(sorte, id);
    try { const s = await F.getDocFromCache(r); if (s.exists()) return s.data().d; } catch (e) { /* pas encore en cache */ }
    const s = await F.getDoc(r);
    if (!s.exists()) throw new Error("absente");
    return s.data().d;
  })().catch(() => { memoire.delete(cle); return ""; }));
  return memoire.get(cle);
}
const remplir = async el => { const d = await image(el.dataset.v ? "vignettes" : "images", el.dataset.v || el.dataset.i); if (d) el.src = d; };
const paresse = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { paresse.unobserve(e.target); remplir(e.target); } }), { rootMargin: "500px" });
const guetter = zone => zone.querySelectorAll("img[data-v],img[data-i]").forEach(i => paresse.observe(i));
const vignette = f => `<img data-v="${x(f.id)}" alt="">`;

/* ---------- Écrans ---------- */
const lu = f => !!moi.lus[f.id];
const coeur = (f, c) => `<button class="${c}" data-fav="${x(f.id)}" aria-pressed="${!!moi.coeurs[f.id]}" aria-label="Favori">${c === "ic" ? COEUR : "<i>" + COEUR + "</i>"}</button>`;
function accueil() {
  $("filtres").innerHTML = [["tout", "Toutes"], ["nonlu", "Non lues"], ["fav", "Favoris"]]
    .map(([k, t]) => `<button data-f="${k}" aria-pressed="${filtre === k}">${t}</button>`).join("");
  const vide = { tout: "Aucune fiche pour l’instant.", nonlu: "Tout est lu. La prochaine fiche apparaîtra ici.", fav: "Aucun favori. Touche le cœur d’une œuvre pour la retrouver ici." };
  $("grille").innerHTML = filtrer(fiches, filtre, moi).map((f, i) => `<div class="oeuvre ${i === 0 && filtre === "tout" ? "une" : ""}">
    <button class="ouvre" data-id="${x(f.id)}"><span class="cadre">${vignette(f)}</span><b>${x(f.titre)}</b><span class="a">${x(f.artiste)}</span></button>
    ${lu(f) ? "" : '<span class="nonlu">Non lu</span>'}${coeur(f, "coeur")}</div>`).join("") || `<p class="vide">${vide[filtre]}</p>`;
  guetter($("grille"));
}
const ligne = (f, detail) => `<button class="res" data-id="${x(f.id)}"><i>${vignette(f)}</i><div><b>${x(f.titre)}</b><span>${detail}</span></div></button>`;
function recherche() {
  const q = $("q").value;
  if (!q.trim()) $("res").innerHTML = '<p class="aide">Artistes</p><div class="noms">' + artistes(fiches).map(a => `<button data-q="${x(a)}">${x(a)}</button>`).join("") + "</div>";
  else $("res").innerHTML = chercher(fiches, q).map(r => ligne(r.fiche, r.extrait
    ? x(r.extrait[0]) + "<mark>" + x(r.extrait[1]) + "</mark>" + x(r.extrait[2]) : x(r.fiche.artiste))).join("") || `<p class="aide">Aucune fiche ne parle de « ${x(q.trim())} ».</p>`;
  guetter($("res"));
}
const lien = u => /^https:\/\//.test(u) ? x(u) : "#";
const couleur = c => /^#[0-9a-f]{6}$/i.test(c) ? c : "transparent";
// Espaces insécables avant la ponctuation double et dans les guillemets, à l'affichage seulement.
const typo = s => x(s).replace(/ (?=[:;!?»])/g, "\u00a0").replace(/« /g, "«\u00a0");
const bloc = p => typeof p === "string" ? `<p>${typo(p)}</p>`
  : p.v ? `<p class="vers">${p.v.map(typo).join("<br>")}</p>`
  : `<div class="figs">${(p.f || []).map(g => `<figure><img data-i="${x(g.i)}" alt=""><figcaption>${x(g.c)}</figcaption></figure>`).join("")}</div>`;
let courante = null;
function fiche(f) {
  courante = f;
  const n = suivante(fiches, f.id, moi), t = f.teinte || [];
  $("fiche").innerHTML = `<div class="bar"><button class="retour" id="retour">${svg('<path d="m15 5-7 7 7 7"/>')}Retour</button>
    <button class="ic revoir" id="revoir" aria-label="Revoir l’œuvre" tabindex="-1">${vignette(f)}</button><button class="ic" data-reglages aria-label="Réglages">${ENGRENAGE}</button>${coeur(f, "ic")}</div>
    <button class="photo" id="photo" aria-label="Voir l’œuvre en grand"><img data-i="${x(f.id)}" width="${+f.w || 1}" height="${+f.h || 1}" alt="${x(f.titre)}"></button>
    <article><h2>${x(f.titre)}</h2><p class="qui">${x(f.artiste)}${f.dates ? " (" + x(f.dates) + ")" : ""}</p>
    <p class="quoi">${[f.annee, f.technique].filter(Boolean).map(s => x(s) + ".").join(" ")}${f.lieu ? "<br>" + x(f.lieu) : ""}</p>
    <p class="par">Par ${x(f.auteur)}, le ${x(dateLongue(f.date))}<br>${+f.min || 1} min de lecture</p>
    <div class="txt">${(f.texte || []).map(bloc).join("")}</div>
    ${f.comp ? `<aside class="comp" style="background:light-dark(${couleur(t[0])},${couleur(t[1])})"><h3>En complément</h3><p>${typo(f.comp)}</p><div>${(f.src || []).map(s => `<a href="${lien(s.u)}" target="_blank" rel="noopener">${x(s.t)}</a>`).join("")}</div></aside>` : ""}
    <p class="credit">${x(f.credit)}</p>${n ? `<div class="suite"><h3>À lire ensuite</h3>${ligne(n, x(n.artiste))}</div>` : ""}</article>`;
  guetter($("fiche"));
  guet.disconnect(); guet.observe($("photo"));
  if (!lu(f)) noter("lus", f.id, true);
}
function route() {
  if (!pret) return;
  const h = decodeURIComponent(location.hash.slice(1)), f = fiches.find(a => a.id === h);
  const ecran = f ? "fiche" : h === "recherche" ? "cherche" : "accueil";
  if (!$("accueil").hidden && ecran !== "accueil") defil = scrollY;
  if (f) fiche(f); else if (ecran === "cherche") recherche(); else accueil();
  montrer(ecran);
  scrollTo(0, ecran === "accueil" ? defil : 0);
  if (ecran === "cherche" && !$("q").value) $("q").focus();
  if (window.ICONE_DEMANDEE) {
    window.ICONE_DEMANDEE = null; history.replaceState(null, "", location.pathname + location.hash);
    if (!INSTALLEE) { aideIcone = "C’est prêt. Touche maintenant Partager, puis « Sur l’écran d’accueil ». Si Culture y est déjà, supprime ensuite l’ancienne icône."; panneau(); $("aspect").showModal(); }
  }
}
const aller = h => { interne = true; location.hash = h; };
const retour = () => { if (interne) history.back(); else location.hash = ""; };

const NOMS_ICONES = {"noir": "Noir", "blanc": "Blanc", "terre": "Terre cuite", "nuit": "Bleu nuit", "sapin": "Vert sapin", "bordeaux": "Bordeaux", "ocre": "Ocre", "canard": "Bleu canard", "prune": "Prune", "rose": "Vieux rose"};
const INSTALLEE = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
// Dans Safari, choisir recharge la page avec l'icône demandée ; dans l'app installée, on ne peut que donner l'adresse.
let iconeVue = window.ICONE, aideIcone = "";
function choisirIcone(k) {
  if (!INSTALLEE) return location.replace(location.pathname + "?icone=" + k);
  iconeVue = k;
  aideIcone = `L’iPhone garde l’icône choisie au moment de l’ajout. Pour avoir celle-ci, copie l’adresse, ouvre-la dans Safari, puis Partager et « Sur l’écran d’accueil ». Supprime ensuite l’ancienne.<button id="copier">Copier l’adresse</button>`;
  panneau();
}
async function copierAdresse(b) {
  const u = location.origin + location.pathname + "?icone=" + iconeVue;
  try { await navigator.clipboard.writeText(u); b.textContent = "Adresse copiée"; } catch (e) { b.textContent = u; }
}
function panneau() {
  const seg = (k, o) => '<div class="seg">' + o.map(([v, t, s]) => `<button data-k="${k}" data-v="${x(v)}" aria-pressed="${R[k] === v}" style="${s || ""}">${x(t)}</button>`).join("") + "</div>";
  $("aspect").innerHTML = "<p>Fond</p>" + seg("mode", [["auto", "Automatique"], ["light", "Clair"], ["dark", "Sombre"]])
    + "<p>Police des textes</p>" + seg("police", [["serif", "Livre", "font-family:Literata,Georgia,serif"], ["sans", "iPhone"]])
    + "<p>Taille des textes</p>" + seg("taille", [[0, "A", "font-size:15px"], [1, "A", "font-size:18px"], [2, "A", "font-size:22px"], [3, "A", "font-size:26px"]])
    + (lecteurs.length ? "<p>Lecteur</p>" + seg("lecteur", lecteurs.map(l => [l.cle, l.nom])) : "")
    + `<p>Icône de l’app</p><div class="icones">${Object.entries(NOMS_ICONES).map(([k, n]) => `<button data-icone="${k}" aria-pressed="${iconeVue === k}" aria-label="${x(n)}"><img src="icons/${k}-180.png" alt=""></button>`).join("")}</div>`
    + (aideIcone ? `<div class="aide-icone" role="status">${aideIcone}</div>` : "")
    + `<button id="ok">Terminé</button><p class="version">Version ${x(window.VERSION)}</p>`;
}

/* ---------- Œuvre en grand ---------- */
const grand = () => $("zoom").querySelector("img");
const petit = () => { $("zoom").classList.remove("gros"); grand().style.cssText = ""; };
async function ouvrirGrand() {
  const f = courante; petit(); grand().removeAttribute("src"); grand().alt = f.titre; $("zoom").showModal();
  const d = await image("images", f.id); if (d && courante === f) grand().src = d;
}
// Agrandit trois fois, en gardant sous le doigt le détail touché.
function agrandir(e) {
  const z = $("zoom"), m = grand();
  if (z.classList.contains("gros")) return petit();
  if (!m.naturalWidth) return;
  const W = z.clientWidth, H = z.clientHeight, k = Math.min(W / m.naturalWidth, H / m.naturalHeight), w = m.naturalWidth * k, h = m.naturalHeight * k;
  const borne = v => Math.min(1, Math.max(0, v)), px = borne((e.clientX - (W - w) / 2) / w), py = borne((e.clientY - (H - h) / 2) / h);
  z.classList.add("gros"); m.style.width = w * 3 + "px"; m.style.height = h * 3 + "px";
  if (h * 3 < H) m.style.marginTop = (H - h * 3) / 2 + "px";
  z.scrollTo(px * w * 3 - W / 2, py * h * 3 - H / 2);
}
const guet = new IntersectionObserver(l => {
  const cache = !l[l.length - 1].isIntersecting, b = $("revoir");
  if (b) { b.classList.toggle("vu", cache); b.tabIndex = cache ? 0 : -1; }
}, { rootMargin: "-60px 0px 0px" });

document.addEventListener("click", e => {
  if (e.target === $("aspect")) return $("aspect").close();
  if (e.target === grand()) return agrandir(e);
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.fav) { const oui = !moi.coeurs[d.fav]; noter("coeurs", d.fav, oui); b.setAttribute("aria-pressed", oui); if (filtre === "fav" && !$("accueil").hidden) accueil(); }
  else if (d.id) aller(d.id);
  else if (d.f) { filtre = d.f; accueil(); }
  else if (d.q) { $("q").value = d.q; recherche(); }
  else if (d.icone) choisirIcone(d.icone);
  else if (b.id === "copier") copierAdresse(b);
  else if (d.lecteur) { regler("lecteur", d.lecteur); suivreLecteur(); }
  else if (d.k) { const avant = R.lecteur; regler(d.k, d.k === "taille" ? +d.v : d.v); panneau(); if (R.lecteur !== avant) { defil = scrollY; suivreLecteur(); } }
  else if ("reglages" in d) { panneau(); $("aspect").showModal(); }
  else if (b.id === "loupe") { $("q").value = ""; aller("recherche"); }
  else if (b.id === "annuler" || b.id === "retour") retour();
  else if (b.id === "ok") $("aspect").close();
  else if (b.id === "photo" || b.id === "revoir") ouvrirGrand();
  else if (b.closest("#zoom")) $("zoom").close();
});
$("q").addEventListener("input", recherche);
addEventListener("hashchange", route);
history.scrollRestoration = "manual";
if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {});
demarrer();

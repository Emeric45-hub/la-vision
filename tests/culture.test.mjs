// Culture : recherche, tri et choix de la fiche suivante, sur des fiches fictives.
import assert from 'node:assert/strict';
import { echapper, plat, debutDeMot, trier, filtrer, chercher, artistes, suivante, dateLongue } from '../culture/js/modele.js';

const F = [
  { id: 'a', titre: 'Le Phare', artiste: 'Ada Zed', lieu: 'Musée du Port', date: '2030-01-02', texte: ['Une œuvre américaine.', { v: ['Un vers', 'deux vers'] }], comp: 'Restauré.' },
  { id: 'b', titre: 'L’Été', artiste: 'Bob Abe', lieu: 'Musée du Port', date: '2030-03-04', texte: ['Le frère de Caïn joue de la guitare sous un grand arbre, tout au bord de la rivière.', { f: [{ i: 'x', c: 'Étude au crayon' }] }], comp: '' },
  { id: 'c', titre: 'Sans titre', artiste: 'Ada Zed', lieu: '', date: '2030-03-04', texte: [], comp: '' }
];
assert.equal(echapper('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
assert.equal(plat('L’Été œuvre').length, 'L’Été œuvre'.length);
assert.equal(debutDeMot(plat('américaine'), 'cain'), -1);
assert.deepEqual(trier(F).map(f => f.id), ['b', 'c', 'a']);
const moi = { lus: { b: true }, coeurs: { a: true } };
assert.deepEqual(filtrer(F, 'nonlu', moi).map(f => f.id), ['a', 'c']);
assert.deepEqual(filtrer(F, 'fav', moi).map(f => f.id), ['a']);
assert.deepEqual(chercher(F, 'cain').map(r => r.fiche.id), ['b']);
assert.equal(chercher(F, 'CAÏN')[0].extrait[1], 'Caïn');
assert.equal(chercher(F, "l'ete")[0].fiche.id, 'b');
assert.deepEqual(chercher(F, 'port').map(r => r.fiche.id), ['a', 'b']);
assert.equal(chercher(F, 'crayon').length, 1);
assert.equal(chercher(F, '  ').length, 0);
assert.deepEqual(artistes(F), ['Bob Abe', 'Ada Zed']);
assert.equal(suivante(F, 'a', moi).id, 'c');
assert.equal(suivante(F, 'c', { lus: { a: 1, b: 1, c: 1 }, coeurs: {} }).id, 'a');
assert.equal(suivante([F[0]], 'a', moi), null);
assert.equal(dateLongue('2030-03-04'), '4 mars 2030');
assert.equal(dateLongue(''), '');
console.log('culture : tous les scénarios passent');

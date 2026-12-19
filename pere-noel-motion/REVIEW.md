# REVIEW — « Père Noël & Cie »

Publicité de 46 s en motion design isométrique 3D, rendue uniquement avec **HyperFrames**
(HTML → MP4). Tout ce qu'on voit est construit en code : la 3D (Three.js, rendue image par image
par HyperFrames), les titres et la carte de suivi (HTML/CSS + GSAP). Aucune image ni vidéo générée par IA.

## Direction visuelle (version 2 : « plus quali, plus mignon »)

- **Style « jouet en pâte à modeler »** : tous les blocs ont des arêtes arrondies et un ombrage lisse
  (fini le facettage low-poly). Les ombres sont plus douces, et une lumière de contre bleutée détache les volumes de la nuit.
- **Personnages chibi** : grosses têtes, grands yeux brillants avec reflets, joues roses et petit sourire.
  - Les lutins ont des chaussures à grelot et un bonnet à pompon.
  - Le Père Noël a une barbe en nuage et un bonnet tombant.
  - Les rennes ont un museau clair et une touffe de poils.
  - Léa porte un pyjama à pois, des chaussons lapin et des couettes. Elle se tourne vers la caméra pour sauter, et la caméra se rapproche d'elle.
- **Village féerique** :
  - guirlandes lumineuses multicolores sous chaque toit ;
  - fenêtres qui rayonnent, avec un reflet chaud sur la neige ;
  - neige épaisse et bombée sur les toits, toits de couleurs variées ;
  - îles aux bords adoucis, sapins avec une boule de neige au sommet.
- **Atmosphère** : il neige pendant les scènes de nuit, le ciel est étoilé avec un scintillement, la lune a un halo,
  une brume de profondeur adoucit les plans larges et un léger vignettage entoure l'image.
- **Typographie** : Fredoka, une police ronde et chaleureuse, pour les titres, la carte de suivi et la signature.
  Le cachet de la lettre est un cœur.

- Vidéo : `renders/pere-noel-cie.mp4` (1920 × 1080, 30 i/s, 1 380 images, H.264 + AAC)
- Rendre à nouveau : `npm install` puis `npm run render` (≈ 16 min sur 4 cœurs, rendu WebGL logiciel)
- Prévisualiser / éditer dans le Studio : `npm run preview`

## L'histoire (storyline A, « Une lettre, une nuit »)

On suit **une seule lettre**, celle de Léa, 7 ans, qui demande « un vélo rouge ».
Le Père Noël est présenté comme un transporteur, avec une carte de suivi de colis.

| Temps | Plan | Ce qu'on voit |
|---|---|---|
| 0–4,6 s | Accroche | La maison de Léa, la nuit. Le drapeau de la boîte aux lettres se lève et la lettre s'envole. « 24 décembre · 21 h 47 ». |
| 4,6–10,6 s | Échelle | Dézoom sur l'archipel : des centaines de lettres partent de chaque cheminée. « Des millions de lettres. » puis « Une nuit. Zéro retard. » |
| 10,6–14,8 s | Révélation | Le QG, avec les lettres aspirées par l'entonnoir. Le titre « Père Noël & Cie » tombe sur la mesure, le toit s'envole et la caméra plonge dedans. |
| 14,8–28,6 s | La chaîne | Carte de suivi Reçue → Triée → Fabriquée → Emballée → Chargée. Scanner, lecture de la lettre, vélo assemblé, paquet emballé, chargement dans la hotte. |
| 29–35,3 s | Le vol | Le traîneau décolle sur le temps fort. Pointillés de route, cadeaux lâchés dans trois cheminées, arrivée chez Léa, plongée dans la cheminée. |
| 35,3–40 s | Le matin | Sortie par l'âtre, l'aube se lève, le cadeau est sous le sapin, « Livrée · 06 h 58 ». Léa entre et saute de joie. |
| 40–46 s | Signature | La pièce se replie, le fond vire au rouge, le cadeau devient le logo. « Père Noël & Cie — Une nuit. Tous les toits. » |

Deux autres pistes sont décrites dans `STORYLINES.md` sans avoir été réalisées :
- **B**, « Le tableau de bord » : le tableau de pilotage des opérations.
- **C**, « Une nuit au QG » : un plan-séquence continu dans l'usine.

## Ce qui a été vérifié, et comment

**Mesuré par outil**
- `hyperframes lint` : 0 erreur.
- `hyperframes check` : OK. Il contrôle les erreurs d'exécution, la mise en page, les contrastes WCAG des textes, le temps de lecture des titres et l'audio.
- Rendu final : 46,0 s, 1 380 images, H.264 1920 × 1080 à 30 i/s, AAC stéréo, 54,0 Mo, rendu en 15 min 49 s.
- Mesure de l'audio du MP4 final (`hyperframes audio`) :
  - −15,9 LUFS intégré ;
  - −11,1 LUFS court terme au maximum ;
  - true peak à −1,0 dBFS, aucun écrêtage ;
  - la plus forte montée tombe à 29,07 s et le pic à 29,28 s, soit le décollage du traîneau, comme prévu.

**Inspecté à l'œil**
- Planches d'images clés à chaque itération (8 tours), aux temps de la liste QA de `SPEC.md`, avec des gros plans sur chaque personnage.
- Une dernière planche a été extraite du MP4 final lui-même.

Corrections faites au fil des tours :
- contraste des titres sur la neige ;
- page de la lettre masquée par le scanner ;
- usine surexposée ;
- traîneau vu de face, puis remis de profil par une orbite caméra ;
- route du vol qui survolait le vide, redessinée au-dessus des toits ;
- Léa qui chevauchait le cadeau ;
- fumée qui cachait la lettre ;
- sous-titre du QG qui chevauchait l'entonnoir, puis supprimé car affiché trop peu de temps pour être lu.

**Non écouté par un humain**
- Le mixage est mesuré mais n'a été écouté par personne.
- La musique (voir ci-dessous) est la partie la plus fragile.

## Son

- **Voix off** : 11 répliques en français, générées en local avec Kokoro (voix `ff_siwis`) via `hyperframes tts`.
  Flora n'est pas disponible dans cet environnement. Pour une diffusion, il est recommandé de réenregistrer
  avec un vrai comédien ou un TTS premium : les fichiers `assets/voice/v01–v11.wav` se remplacent un par un,
  aux mêmes durées.
- **Musique** : `assets/music/bed.wav` est **synthétisée par code** (`assets/music/make_bed.py`, numpy).
  Elle comprend :
  - célesta et glockenspiel ;
  - basse pizzicato (Karplus-Strong) ;
  - grelots et nappe ;
  - tempo 120 BPM, mesures calées sur les secondes impaires ;
  - un silence de 28 à 29 s ;
  - le refrain de *Jingle Bells* (domaine public) à partir du décollage.

  Elle est déterministe et baisse d'elle-même sous la voix. C'est un placeholder de qualité « maquette » :
  à remplacer par une musique sous licence pour une diffusion réelle, en gardant 120 BPM et le temps fort à 29,0 s.
- **Bruitages** : la bibliothèque SFX fournie avec HyperFrames, soit 24 effets placés à l'image près
  (drapeau, envol, toit, scanner, clics des étapes, nœud, montée, décollage, cheminées, scintillement final).

## Le plan le plus faible

- **30 s environ**, la transition du quai au premier village. Pendant environ une demi-seconde, on voit surtout
  du ciel avec les pointillés de route, le temps que la caméra tourne de 90°. Le rythme le porte, mais c'est
  le plan le moins dense.
- **Le QG vu de l'intérieur** (15–28 s) : l'usine reste plus sobre que le village. Il n'y a ni guirlandes
  ni décor festif dans le hall : c'est la prochaine piste d'amélioration.

## Avertissements laissés volontairement

- `nested_structure_needs_subcomposition` / `timeline_track_too_dense` : le lint suggère de découper titres,
  carte et signature en sous-compositions. Cela n'a aucun effet sur le rendu. Tout le monde 3D partage un seul
  canvas et une seule horloge, ce qui est plus simple à garder synchrone en un seul fichier.
- `canvas_content_at_edge` : le monde 3D et la couche de neige sont plein cadre, c'est voulu.
- `KHR_parallel_shader_compile` : avertissement du rendu WebGL logiciel, sans effet.

## Crédits et licences

- [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) : moteur de rendu et bruitages.
- Three.js r187 (MIT, `assets/vendor/three.LICENSE.txt`), GSAP 3.15 (licence standard GreenSock, gratuite).
- Polices Fredoka et Caveat (SIL Open Font License), via Google Fonts.
- *Jingle Bells*, James Lord Pierpont, 1857 (domaine public). Arrangement et synthèse originaux.
- Voix : Kokoro-82M (Apache-2.0), voix `ff_siwis`.

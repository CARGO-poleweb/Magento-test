# SPEC — Père Noël & Cie (storyline A, « Une lettre, une nuit »)

GOAL:    the viewer smiles at Santa run like a parcel company, and remembers "livré avant le matin".
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps.
TIME:    46.0 s x 30 = 1380 frames. Music 120 BPM, beat = 15 frames, bar lines on odd seconds (1, 3, 5 …).

LOOK:
- Sky (DOM, behind a transparent WebGL canvas): radial #2B4C7E → #17305A → #0E1F3D at night;
  dawn #F9E3C6 / #F4B98E for the morning; flood to Santa red #C8202A for the end card.
- World: soft "clay toy" isometric dioramas on floating islands: rounded edges, smooth shading, chibi characters
  with big glossy eyes and rosy cheeks. Orthographic camera, elevation 35.26°, azimuth 45° ± 8°.
  Snow #EEF4F8, island rock #4E6A8E / #3A5070, walls cream #F3E6CF, peach #F6C9A8, pale blue #CFE3EA, butter #F2DC9B,
  roof edge #8C3B2F, pine #1F5B45, lit windows #FFC85A (unlit material), wood #8B5A3C.
- Accent: Santa red #D7262E only on Santa, the sleigh, Léa's letter seal, the bike/gift, and the end card.
  Gold #F4B63F for ribbon, route dots, done steps.
- Light: cool moon key #DCE6FF from front-left (top face brightest, left face mid, right face darkest),
  hemisphere fill, one soft shadow map following the camera, a cool back light. Light only comes from things in the
  scene (windows, fairy lights, street lamps, the moon); falling snow and a faint depth haze at night. No lens flare.
- Type: Fredoka 700 for titles (96–128 px), Fredoka 500–600 for small lines (28–44 px),
  Caveat 600 only on Léa's handwritten letter. Ink #FFF6E8 on night, #1C2433 on the tracking card.

OBJECTS: Léa's house (wreath on the door, lit windows, chimney), green mailbox with a red flag, envelopes with a red wax
  seal, the HQ (brick hall, sawtooth snowy roof, funnel, sign « PÈRE NOËL & CIE »), conveyor, scanner arch, elves,
  red bike, cardboard box → red paper + gold ribbon, sleigh with sack, four reindeer, Santa, living room
  (fireplace, tree, stockings, window), Léa in pyjamas.

MOTION: arrivals expo.out / power4.out; camera power2.inOut; zoom-through power3.in; springs damping 0.5 on
  parts that land (bike, bow), never on opacity. Titles: per-word blur-in 0.13 s, 0.08 s apart, dead still once landed.

SHOTS:
- 0.0–4.6  Hook. Léa's house close (h≈4.3). 1.3 flag snaps up · 1.9 letter rises · 2.7 launches, camera follows it up
  and out. Date line « 24 décembre · 21 h 47 ». VO v01 @0.5.
- 4.6–10.6 Scale. Pull back to the whole archipelago, letters stream from every house. « Des millions de lettres. »
  then « Une nuit. Zéro retard. ». VO v02 @4.75, v03 @7.3 (ends before the whip so « seule nuit » stays clear). 9.4 whip up to the HQ.
- 10.6–14.8 Reveal. HQ island, letters pour into the funnel. Title « Père Noël & Cie » lands 13.0 on the bar.
  14.0 roof flies off, front walls sink, camera dives in. VO v04 @10.9.
- 14.8–28.6 Proof. Tracking card (Reçue · Triée · Fabriquée · Emballée · Chargée · Livrée).
  Trier: Léa's letter drops on the belt, scanner, the page opens (« un vélo rouge ! — Léa, 7 ans »).
  Fabriquer: bike frame + wheels land. Emballer: box drops, red paper wipes up, ribbon, bow.
  Charger: gift rides the incline into the sack. VO v05 @15.4, v06 @18.7, v07 @22.1, v08 @25.1.
- 28.0–29.0 music break (riser only). 29.0 sleigh launches on the downbeat, chorus starts.
- 29.0–35.3 Payoff flight. Route dots draw behind the sleigh, gifts drop on rooftops, arrival over Léa's roof,
  gift into the chimney, camera dives into the chimney. VO v09 @29.4.
- 35.3–40.0 Morning. Cut through the dark into the fireplace, pull out of the living room, gift bounces under the tree,
  dawn floods the window and the sky, « Livrée ✓ », Léa runs in and jumps. VO v10 @36.6.
- 40.0–46.0 End card. Room folds away, sky floods red, the gift turns into the mark, wordmark « Père Noël & Cie »
  wipes in, tagline « Une nuit. Tous les toits. », CTA « Lettres acceptées jusqu'au 24 décembre, minuit. ». VO v11 @41.0.

BANNED: dark void with small floating things (the islands fill the frame), bloom or particles that do not belong to the scene,
  purple-blue mesh gradients, glass cards, pill chips, everything centred, fade-and-slide-up on every element,
  titles drifting after landing, logo docked in a corner, three cards in a row, a fake URL.

QA: frame 0 (thumbnail reads: house, mailbox, night), 6.0 (streams over the archipelago), 13.2 (title + HQ),
  16.9 (letter page readable), 19.8 (bike), 23.4 (wrapped gift), 26.0 (sack), 31.5 (route over villages),
  34.9 (chimney dive), 36.0 (room), 38.6 (Léa jumps), 44.0 (end card).

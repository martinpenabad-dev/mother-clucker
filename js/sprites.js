(function (global) {
  'use strict';

  const PALETTE = {
    '.': null,
    ' ': null,
    // Deep outline & shadows
    'k': '#140e18', // deep ink outline
    'd': '#2c2233', // dark shadow slate
    // Chicken hero feathers & combat gear
    'w': '#fff6e0', // bright cream highlight
    'c': '#e6cfa8', // warm feather mid
    'u': '#b89b72', // deep feather shadow
    'r': '#d92638', // crimson comb / Rambo headband
    'R': '#ff4d5a', // bright red highlight
    'a': '#7a1220', // dark crimson shadow
    'o': '#f77f00', // orange beak / talons
    'y': '#ffd166', // gold / muzzle highlight
    'Y': '#fff3b0', // white-hot spark
    'v': '#4f6d3a', // olive tactical vest
    'V': '#749852', // olive highlight
    'g': '#314424', // dark olive
    'n': '#7f4f24', // leather strap / wood
    'l': '#b5651d', // light wood / bronze
    'L': '#e09f5a', // tan highlight
    // Metal & military steel
    's': '#7d8a9c', // steel mid
    'S': '#c4d0de', // steel specular
    'z': '#434d5e', // steel dark
    'Z': '#272d38', // gunmetal shadow
    // Aviator / enemy accents
    'p': '#5e2b7a', // dark purple / visor shadow
    'P': '#9d4edd', // bright violet
    'b': '#1f2433', // crow feather dark
    'B': '#49536e', // crow highlight
    't': '#52b788', // emerald / wind / lens
    'T': '#95d5b2', // bright teal lens
    'e': '#ff9f1c', // amber / caution
    'E': '#ff5400', // fiery orange
  };

  const OUTLINE = 'k';

  function hexToRgb(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  function shadeHex(hex, amt) {
    // amt > 0 lightens toward white, amt < 0 darkens toward black
    const [r, g, b] = hexToRgb(hex);
    const f = (c) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }

  // Rows may be ragged: width = longest row, missing chars are transparent.
  // opts.shade (default true): automatic rim-light / under-shade pass for volume.
  function makeSprite(rows, customPalette, opts) {
    const h = rows.length;
    let w = 0;
    for (const r of rows) w = Math.max(w, r.length);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const pal = customPalette ? Object.assign({}, PALETTE, customPalette) : PALETTE;
    const shade = !opts || opts.shade !== false;
    const at = (x, y) => (y < 0 || y >= h || x < 0 || x >= w ? '.' : rows[y][x] || '.');
    const isEdge = (ch) => !pal[ch] || ch === OUTLINE;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = at(x, y);
        let color = pal[ch];
        if (!color) continue;
        if (shade && ch !== OUTLINE) {
          if (isEdge(at(x, y - 1))) color = shadeHex(color, 0.24);
          else if (isEdge(at(x, y + 1))) color = shadeHex(color, -0.2);
          else if (isEdge(at(x - 1, y)) && isEdge(at(x, y - 2))) color = shadeHex(color, 0.1);
        }
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return canvas;
  }

  // Head anchor of a chicken frame (right-facing): the comb's center column and its top row.
  function headAnchor(rows) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      const i = row.indexOf('R');
      if (i < 0) continue;
      let a = i;
      let b = i;
      while (a > 0 && row[a - 1] !== OUTLINE && row[a - 1] !== '.') a--;
      while (b < row.length - 1 && row[b + 1] !== OUTLINE && row[b + 1] !== '.') b++;
      return { x: (a - 1 + b + 1) / 2, y: Math.max(0, y - 1) };
    }
    return { x: 10, y: 0 };
  }

  function makeFlipped(canvas) {
    const flipped = document.createElement('canvas');
    flipped.width = canvas.width;
    flipped.height = canvas.height;
    const ctx = flipped.getContext('2d');
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(canvas, 0, 0);
    return flipped;
  }

  function buildDirectional(rows, customPalette) {
    const right = makeSprite(rows, customPalette);
    const left = makeFlipped(right);
    return { right, left };
  }

  // =========================================================================
  // 24x24 METAL SLUG HERO CHICKEN (headband, tactical vest, chunky shading)
  // =========================================================================
  const CHICKEN_IDLE_1 = [
    '.........kkk............',
    '........kRRrk...........',
    '.......krrrrak..........',
    '.......kwwwwk...........',
    '..kkk..kwwwwwk..........',
    '.krrrk.kRRRRrk..........',
    '..krrrkrrrrrrk..........',
    '...kakkwwwwkSwk.........',
    '....kwwwwwwwkskk........',
    '....kwwwwwcckooo........',
    '....kccccuurkook........',
    '..kkkcuukvvvvuk.........',
    '.kwwwkckvVVnvvk.........',
    '.kwwwwkcvVnnvwwk........',
    '.kwwwcckvVVvvwwck.......',
    '..kccuuukvvvvccuk.......',
    '...kccuuukgggccuk.......',
    '....kcuuukkkkkuk........',
    '.....kkkkkkkkkk.........',
    '......kk....kk..........',
    '......oo....oo..........',
    '.....kooo..kooo.........',
    '.....kkkk..kkkk.........',
    '........................',
  ];

  const CHICKEN_IDLE_2 = [
    '........................',
    '.........kkk............',
    '........kRRrk...........',
    '.......krrrrak..........',
    '.......kwwwwk...........',
    '..kkk..kwwwwwk..........',
    '.krrrk.kRRRRrk..........',
    '..krrrkrrrrrrk..........',
    '...kakkwwwwkSwk.........',
    '....kwwwwwwwkskk........',
    '....kwwwwwcckooo........',
    '....kccccuurkook........',
    '..kkkcuukvvvvuk.........',
    '.kwwwkckvVVnvvk.........',
    '.kwwwwkcvVnnvwwk........',
    '.kwwwcckvVVvvwwck.......',
    '..kccuuukvvvvccuk.......',
    '...kccuuukgggccuk.......',
    '....kcuuukkkkkuk........',
    '.....kkkkkkkkkk.........',
    '......kk....kk..........',
    '......oo....oo..........',
    '.....kooo..kooo.........',
    '.....kkkk..kkkk.........',
  ];

  const CHICKEN_RUN_1 = [
    '.........kkk............',
    '........kRRrk...........',
    '.......krrrrak..........',
    '.......kwwwwk...........',
    '.kkk...kwwwwwk..........',
    'krrrk..kRRRRrk..........',
    '.krrrakrrrrrrk..........',
    '..kkakkwwwwkSwk.........',
    '....kwwwwwwwkskk........',
    '....kwwwwwcckooo........',
    '....kccccuurkook........',
    '.kkkkcuukvvvvuk.........',
    'kwwwwkckvVVnvvk.........',
    'kwwwcckcvVnnvwwk........',
    '.kccuuukvVVvvwwck.......',
    '..kccuuukvvvvccuk.......',
    '...kcuuukgggccuk........',
    '....kkkkkkkkkkk.........',
    '.....kk......kk.........',
    '....koo.......oo........',
    '...kooo.......kooo......',
    '...kkkk.......kkkk......',
    '........................',
    '........................',
  ];

  const CHICKEN_RUN_2 = [
    '........................',
    '.........kkk............',
    '........kRRrk...........',
    '.......krrrrak..........',
    '.......kwwwwk...........',
    '..kkk..kwwwwwk..........',
    '.krrrk.kRRRRrk..........',
    '..krrrkrrrrrrk..........',
    '...kakkwwwwkSwk.........',
    '....kwwwwwwwkskk........',
    '....kwwwwwcckooo........',
    '....kccccuurkook........',
    '..kkkcuukvvvvuk.........',
    '.kwwwkckvVVnvvk.........',
    '.kwwwwkcvVnnvwwk........',
    '.kwwwcckvVVvvwwck.......',
    '..kccuuukvvvvccuk.......',
    '...kccuuukgggccuk.......',
    '....kkkkkkkkkkk.........',
    '.......kk..kk...........',
    '.......oo..oo...........',
    '......koookooo..........',
    '......kkkkkkkk..........',
    '........................',
  ];

  const CHICKEN_JUMP = [
    '.........kkk............',
    '........kRRrk...........',
    '.......krrrrak..........',
    '.......kwwwwk...........',
    '.kkk...kwwwwwk..........',
    'krrrk..kRRRRrk..........',
    '.krrrakrrrrrrk..........',
    '..kkakkwwwwkSwk.........',
    '....kwwwwwwwkskk........',
    '....kwwwwwcckooo........',
    '.kkkkccccuurkook........',
    'kwwwwkcckvvvvuk.........',
    'kwwwcckcvVVnvvk.........',
    '.kccuuukvVnnvwwk........',
    '..kccuuukvVVvvwwk.......',
    '...kcuuukvvvvcck........',
    '....kkkkkkkkkkk.........',
    '.....oo......oo.........',
    '....kooo....kooo........',
    '....kkkk....kkkk........',
    '........................',
    '........................',
    '........................',
    '........................',
  ];

  const CHICKEN_GLIDE_1 = [
    '.........kkk............',
    '.kkkk...kRRrk...........',
    'kwwwwkkkrrrrak..........',
    'kwwwwwwkwwwwk...........',
    '.kwwwcckwwwwwk..........',
    '..kccuukRRRRrk..........',
    '...kccukrrrrrrk.........',
    '....kukkwwwwkSwk........',
    '.....kwwwwwwwkskk.......',
    '.....kwwwwwcckooo.......',
    '.....kccccuurkook.......',
    '......kckvvvvuk.........',
    '......kcvVVnvvkk........',
    '.......kvVnnvwwck.......',
    '.......kvVVvvccuk.......',
    '........kvvvvccuk.......',
    '........kgggccuk........',
    '.........kkkkkk.........',
    '........oo....oo........',
    '.......kooo..kooo.......',
    '.......kkkk..kkkk.......',
    '........................',
    '........................',
    '........................',
  ];

  const CHICKEN_GLIDE_2 = [
    '.........kkk............',
    '........kRRrk...........',
    '.......krrrrak..........',
    '.......kwwwwk...........',
    '.......kwwwwwk..........',
    '..kkk..kRRRRrk..........',
    '.krrrk.krrrrrrk.........',
    '..krrrkwwwwkSwk.........',
    '...kakkwwwwwwkskk.......',
    '.kkkkkwwwwcckooo........',
    'kwwwwkccccuurkook.......',
    'kwwwcckckvvvvuk.........',
    '.kccuukcvVVnvvk.........',
    '..kccukcvVnnvwwk........',
    '...kccukvVVvvwwck.......',
    '....kccukvvvvccuk.......',
    '.....kcckgggccuk........',
    '......kkkkkkkkk.........',
    '.......oo....oo.........',
    '......kooo..kooo........',
    '......kkkk..kkkk........',
    '........................',
    '........................',
    '........................',
  ];

  const CHICKEN_PECK = [
    '........................',
    '...........kkk..........',
    '..........kRRrk.........',
    '.........krrrrak........',
    '.........kwwwwk.........',
    '..kkk....kwwwwwk........',
    '.krrrk...kRRRRrk........',
    '..krrrk..krrrrrrk.......',
    '...kakk..kwwwwkSwk......',
    '....kwwkkkwwwwwwkskk....',
    '...kwwwwwwwwwwwcckoooYY.',
    '..kwwwwccccuuurrkookyyyY',
    '..kwwwccuukvvvvuk..kooo.',
    '...kccuuukvVVnvvk.......',
    '....kcuuukvVnnvwwk......',
    '.....kcuukvVVvvwwck.....',
    '......kccukvvvvccuk.....',
    '.......kcckgggccuk......',
    '........kkkkkkkkk.......',
    '........kk....kk........',
    '........oo....oo........',
    '.......kooo..kooo.......',
    '.......kkkk..kkkk.......',
    '........................',
  ];

  const CHICKEN_KICK = [
    '........kkk.............',
    '.......kRRrk............',
    '......krrrrak...........',
    '......kwwwwk............',
    '.kkk..kwwwwwk...........',
    'krrrk.kRRRRrk...........',
    '.krrrkrrrrrrk...........',
    '..kkakwwwwkSwk..........',
    '...kwwwwwwwkskk.........',
    '...kwwwwwcckooo.........',
    '...kccccuurkook.........',
    '.kkkcuukvvvvuk..........',
    'kwwwkckvVVnvvk..........',
    'kwwcckcvVnnvwwk....kkk..',
    '.kcuuukvVVvvwwck..koooY.',
    '..kcuuukvvvvccuk.koooYY.',
    '...kcuukgggccukkkkoooEE.',
    '....kkkkkkkkkkkkkkkeee..',
    '.....kk.................',
    '....koo.................',
    '...kooo.................',
    '...kkkk.................',
    '........................',
    '........................',
  ];

  // =========================================================================
  // 20x16 METAL SLUG ENEMIES (Mini-Tank Beetle, Ironclad Crab, Aviator Crow)
  // =========================================================================
  const BEETLE_1 = [
    '....................',
    '.........kkkk.......',
    '........kVVVvk......',
    '......kkvVVvvkk.....',
    '....kkVVvvvvvvVkk...',
    '...kVVvvvvvvvTtkkk..',
    '..kVvvvvvvvkkTTkkkk.',
    '..kvvvvvvvkRRkzzzzk.',
    '.kggggggggkRRkssSSk.',
    '.kgggggggggkkzzzzk..',
    '.kzzzzzzzzzzzzzzk...',
    'kZSSSSSSSSSSSSSSZk..',
    'kZsZsZsZsZsZsZsZZk..',
    'kZZZZZZZZZZZZZZZZk..',
    '.kkkkkkkkkkkkkkkk...',
    '....................',
  ];

  const BEETLE_2 = [
    '....................',
    '.........kkkk.......',
    '........kVVVvk......',
    '......kkvVVvvkk.....',
    '....kkVVvvvvvvVkk...',
    '...kVVvvvvvvvTtkkk..',
    '..kVvvvvvvvkkTTkkkk.',
    '..kvvvvvvvkRRkzzzzk.',
    '.kggggggggkRRkssSSk.',
    '.kgggggggggkkzzzzk..',
    '.kzzzzzzzzzzzzzzk...',
    'kZSSSSSSSSSSSSSSZk..',
    'kZZsZsZsZsZsZsZsZk..',
    'kZZZZZZZZZZZZZZZZk..',
    '.kkkkkkkkkkkkkkkk...',
    '....................',
  ];

  const ARMORED_1 = [
    '......kkkkkk........',
    '....kkSSSSSSkk......',
    '...kSSssssssSSk.....',
    '..kSsszzzzzzssSk....',
    '.kSszSSSSSSSSzsSk...',
    'kSszeekRRRRkeessSk..',
    'kSszeekrrrrkeessSk..',
    'kSsszzzzzzzzzzssSk..',
    'kzzzzeeekkeekzzzzk..',
    'kZZZekzzekzzkeZZZk..',
    '.kkkkkkkkkkkkkkkk...',
    '..kzzk..kk..kzzk....',
    '.kZZZk.kZZk.kZZZk...',
    '.kkkk..kkkk..kkkk...',
    '....................',
    '....................',
  ];

  const ARMORED_2 = [
    '......kkkkkk........',
    '....kkSSSSSSkk......',
    '...kSSssssssSSk.....',
    '..kSsszzzzzzssSk....',
    '.kSszSSSSSSSSzsSk...',
    'kSszeekRRRRkeessSk..',
    'kSszeekrrrrkeessSk..',
    'kSsszzzzzzzzzzssSk..',
    'kzzzzeeekkeekzzzzk..',
    'kZZZekzzekzzkeZZZk..',
    '.kkkkkkkkkkkkkkkk...',
    '...kzzk..kk..kzzk...',
    '..kZZZk.kZZk.kZZZk..',
    '..kkkk..kkkk..kkkk..',
    '....................',
    '....................',
  ];

  const CROW_1 = [
    '....................',
    '..kkkkk.............',
    '.kBBBBbkk...........',
    'kBBbbbbbbkk.........',
    '.kBbbbbbbbBkk.......',
    '..kbbbbbbnnkSSk.....',
    '...kbbbbnnkTTTTk....',
    '....kbbbbbkkkkkkooo.',
    '.....kbbbRRRbbkoook.',
    '......kkRRRRkkkk....',
    '......kssSSsszk.....',
    '.......kzzzzzk......',
    '........o...o.......',
    '....................',
    '....................',
    '....................',
  ];

  const CROW_2 = [
    '....................',
    '....................',
    '.....kkkkkkk........',
    '...kkbbbbnnkSSk.....',
    '..kbbbbbbnnkTTTTk...',
    '.kBBbbbbbbkkkkkkooo.',
    'kBbbbbbbRRRbbkoook..',
    '.kkkbbRRRRkkkk......',
    '...kBbbssSSsszk.....',
    '...kBBbkzzzzzk......',
    '....kk..o...o.......',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
  ];

  // Collectibles & Props
  const SEED_1 = [
    '......kkkk......',
    '.....kYYYYk.....',
    '....kYyyyyYk....',
    '...kyySSSSyyk...',
    '...kyySyyyyyk...',
    '...kyyyyyyyek...',
    '....kyyeeeek....',
    '....kllllllk....',
    '.....klnnlk.....',
    '......kkkk......',
  ];

  const SEED_2 = [
    '......kkkk......',
    '.....kyyyyk.....',
    '....kySSSSyk....',
    '....kySyyyyk....',
    '....kyyyyeyk....',
    '....kyeeeeyk....',
    '.....kllllk.....',
    '.....klnnlk.....',
    '......kkkk......',
    '................',
  ];

  const HEART_ITEM = [
    '..kkkk....kkkk..',
    '.kRRRRk..krrrrk.',
    'kRYRRrrkkrrrrrak',
    'kRrrrrrrrrrrrrak',
    'krrrrrrrrrrraaak',
    '.krrrrrrrrraaak.',
    '..krrrrrrraaak..',
    '...krrrrraaak...',
    '....krrraaak....',
    '.....kraaak.....',
    '......kkkk......',
  ];

  const GOLDEN_EGG = [
    '.....kkkkkk.....',
    '...kkYYYYYYkk...',
    '..kYYSSSSyyyyk..',
    '.kYYSSyyyyyyyyk.',
    '.kYYSyyyyyyyeyk.',
    'kyyyyyyyyyyeeeyk',
    'kyyyyyyyyyeeelly',
    'kyyyyyyyyeeelllk',
    'kyyyyyyyeeellllk',
    '.kyyyyyeeellllk.',
    '.klllllllnnnllk.',
    '..kllllllllllk..',
    '...kkkkkkkkkk...',
  ];

  const ICON_GLIDE = [
    '................',
    '..........kkk...',
    '........kkwwwk..',
    '......kkwwwwwk..',
    '....kkwwwcccwk..',
    '...kwwwwccwwk...',
    '..kwwwccwwwk....',
    '.kwwccwwwwk.....',
    '.kwwwwwwkk......',
    '..kwwwkk........',
    '..T.kk...T......',
    '.TT.....TT......',
    '................',
    '................',
    '................',
    '................',
  ];

  const ICON_PECK = [
    '................',
    '....kkk.........',
    '...kRRrk........',
    '..krrrrak.......',
    '..kwwwwk........',
    '..kwwwwwkSwk....',
    '..kwwwwwwwkoooY.',
    '...kwwwwwrkoooYY',
    '....kwwwwk..yY..',
    '.....kkkk.......',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ];

  const ICON_KICK = [
    '................',
    '.....kkk........',
    '....kRRrk.......',
    '....kwwwwk......',
    '...kvVVnvvk.....',
    '...kvVnnvvk.oo..',
    '...kkkkkkk.oooY.',
    '.....o....oooYY.',
    '....oo.....EEE..',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ];

  // =========================================================================
  // 20x16 RAT SOLDIER (steel pot helmet, olive fatigues, bolt-action rifle)
  // =========================================================================
  const RAT_PAL = {
    f: '#8c7b6b', // fur
    F: '#b8a691', // fur highlight
    h: '#5b4b40', // fur shadow
    q: '#e8939b', // pink ear / nose / tail
  };

  const RAT_1 = [
    '....................',
    '......kkkkk.........',
    '....kkVVVvvkk.......',
    '...kVVvvvvvvgk......',
    '..kggggggggggkk.....',
    '..kqkfFFFFffffk.....',
    '...kfFFFkFFffffkk...',
    '...kffffffffffffqk..',
    '....kkhfffffhkkkk...',
    '...kvVVvvvvkknnZZZZk',
    '..kvVvvvvvhnnzZzzzZk',
    'qkkvvvvvvhhkkkkkkkk.',
    'kq.kgggggggk........',
    '.k..khk..khk........',
    '....kkkk.kkkk.......',
    '....................',
  ];

  const RAT_2 = [
    '....................',
    '......kkkkk.........',
    '....kkVVVvvkk.......',
    '...kVVvvvvvvgk......',
    '..kggggggggggkk.....',
    '..kqkfFFFFffffk.....',
    '...kfFFFkFFffffkk...',
    '...kffffffffffffqk..',
    '....kkhfffffhkkkk...',
    '...kvVVvvvvkknnZZZZk',
    '..kvVvvvvvhnnzZzzzZk',
    '.kkvvvvvvhhkkkkkkkk.',
    'qq.kgggggggk........',
    'k...kkhk.khk........',
    '.....kkkkkkk........',
    '....................',
  ];

  // Helmet overlays for the chicken (right-facing), 11 wide, bottom brim on row 5.
  const HELMET_1 = [
    '...kkkkk...',
    '.kkVVVvvkk.',
    'kVVvvvvvvgk',
    'kVvvvvvvvgk',
    'kgggggggggk',
    '.kkkkkkkkk.',
  ];
  const HELMET_2 = [
    '...kkkkk...',
    '.kkVVVvvkk.',
    'kVVvvvYvvgk',
    'kVvvvYYYvgk',
    'kgggggggggk',
    '.kkkkkkkkk.',
  ];
  const HELMET_3 = [
    '...kkkkk...',
    '.kkVVVvvkk.',
    'kVVvvvYvvgk',
    'kVvvvYYYvgk',
    'kgggkTTkTTk',
    '.kkkkkkkkkk',
  ];

  const ICON_DASH = [
    '................',
    '.........kkk....',
    '........kRRrk...',
    '.......kwwwwk...',
    '..TT...kwwwwkSk.',
    '.......kRRRRkooo',
    'TTTTT.kwwwwwkook',
    '.....kwwccccuk..',
    '..TTkwwcvVVvuk..',
    '....kccvVnnvk...',
    'TTT..kkvvvvkk...',
    '.......kgggk....',
    '.......ko..ko...',
    '......koo.koo...',
    '......kkk.kkk...',
    '................',
  ];

  const ICON_DOUBLEJUMP = [
    '.......kk.......',
    '......kwwk......',
    '.....kwwwwk.....',
    '....kwwwwwwk....',
    '...kkkkwwkkkk...',
    '......kwck......',
    '......kcuk......',
    '.......kk.......',
    '.......kk.......',
    '......kYYk......',
    '.....kYyyyk.....',
    '....kYyyyyyk....',
    '...kkkkyekkkk...',
    '......kyek......',
    '......keek......',
    '.......kk.......',
  ];

  const ICON_POUND = [
    '.....kkkkkk.....',
    '.....kSssZk.....',
    '.....kSszZk.....',
    '.....kSszZk.....',
    '..kkkkSszZkkkk..',
    '..kSSSsssszzZk..',
    '...kSsssszzZk...',
    '....kSsszzZk....',
    '.....kSszZk.....',
    '......kszk......',
    'Y.Y....kk....Y.Y',
    '.Y............Y.',
    'kkkkkkkkkkkkkkkk',
    'kLlnlLlnlLlnlLlk',
    'knnnnnnnnnnnnnnk',
    'kkkkkkkkkkkkkkkk',
  ];

  const ICON_ARMOR = [
    '................',
    '................',
    '.....kkkkkk.....',
    '...kkVVVVvvkk...',
    '..kVVVvvvvvvgk..',
    '..kVVvvvvYvvgk..',
    '.kVVvvvvYYYvvgk.',
    '.kVvvvvvvYvvvgk.',
    '.kVvvvvvYvYvvgk.',
    '.kvvvvvvvvvvvgk.',
    'kggggggggggggggk',
    'kZzzzzzzzzzzzzZk',
    '.kkkkkkkkkkkkkk.',
    '..kn........nk..',
    '...knn....nnk...',
    '.....kkkkkk.....',
  ];

  const ICON_MAXHP = [
    '..kkkk....kkkk..',
    '.kRRRRk..krrrrk.',
    'kRYRRrrkkrrrrrak',
    'kRrrrrrkkrrrrrak',
    'krrrrrkwwkrrraak',
    'krrrkkkwwkkkraak',
    '.krrkwwwwwwkaak.',
    '..krkkkwwkkkak..',
    '...krrkwwkraak..',
    '....krrkkraak...',
    '.....krraaak....',
    '......kaak......',
    '.......kk.......',
  ];

  const SHIELD_PAL = {
    i: '#3a86ff',
    I: '#9cd0ff',
    j: '#1d3fa8',
    J: '#f0f8ff',
  };
  const ICON_SHIELD = [
    '.....kkkkkk.....',
    '...kkIIIiiikk...',
    '..kIJJIiiiiijk..',
    '.kIJJIiiiiiiijk.',
    '.kIJIiiiiiiiijk.',
    'kIIIiiiiiiiiijjk',
    'kIiiiiiiiiiiijjk',
    'kiiiiiiiiiiiijjk',
    'kiiiiiiiiiiijjjk',
    'kiiiiiiiiiiijjjk',
    '.kiiiiiiiiijjjk.',
    '.kjiiiiiiijjjjk.',
    '..kjjiiijjjjjk..',
    '...kkjjjjjjkk...',
    '.....kkkkkk.....',
    '................',
  ];

  const ICON_MAGNET = [
    '................',
    '..kkkkk..kkkkk..',
    '..kSSsk..kSSsk..',
    '..kSszk..kSszk..',
    '..kkkkk..kkkkk..',
    '..kRrrk..kRrak..',
    '..kRrrk..kRrak..',
    '..kRrrk..kRrak..',
    '..kRrrrkkRrrak..',
    '..kRRrrrrrrrak..',
    '...kRrrrrrraak..',
    '....kkaaaaakk...',
    '......kkkkk.....',
    'Y..............Y',
    '.Y............Y.',
    '................',
  ];

  // Pad a sprite into a w x h box (centered).
  function padCanvas(src, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(src, Math.floor((w - src.width) / 2), Math.floor((h - src.height) / 2));
    return c;
  }

  // Integer upscale (crisp) for DOM icons.
  function upscale(src, k) {
    const c = document.createElement('canvas');
    c.width = src.width * k;
    c.height = src.height * k;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  // Palette swaps for the other playable chickens (same frames as Ricky).
  const CHARACTER_PALETTES = {
    ricky: null,
    // Jenny the Henny: russet-brown hen, pink bandana, purple vest.
    jenny: {
      w: '#fbe3c4', c: '#d8945a', u: '#9a5a2e',
      r: '#e0457b', R: '#ff7eb0', a: '#8a1f48',
      v: '#6a4c93', V: '#9a7cc4', g: '#3e2a5c',
    },
    // Big Daddy: jet-black rooster, red bandana, black vest, gold chain.
    bigdaddy: {
      w: '#6f6880', c: '#3d3647', u: '#221d2b',
      v: '#2a2a30', V: '#4a4a55', g: '#15151a',
      n: '#f2c14e', S: '#ffe9a8',
    },
  };

  function createSprites() {
    if (typeof document === 'undefined') {
      return {};
    }
    const chickenRows = {
      idle1: CHICKEN_IDLE_1,
      idle2: CHICKEN_IDLE_2,
      run1: CHICKEN_RUN_1,
      run2: CHICKEN_RUN_2,
      jump: CHICKEN_JUMP,
      glide1: CHICKEN_GLIDE_1,
      glide2: CHICKEN_GLIDE_2,
      peck: CHICKEN_PECK,
      kick: CHICKEN_KICK,
    };
    const chicken = {};
    const heads = {};
    for (const key of Object.keys(chickenRows)) {
      chicken[key] = buildDirectional(chickenRows[key]);
      heads[key] = headAnchor(chickenRows[key]);
      chicken[key].head = heads[key];
    }

    // Every playable chicken: same frames, own palette. Portraits for the select screen.
    const characters = {};
    const portraits = {};
    for (const id of Object.keys(CHARACTER_PALETTES)) {
      const pal = CHARACTER_PALETTES[id];
      const set = {};
      for (const key of Object.keys(chickenRows)) {
        set[key] = pal ? buildDirectional(chickenRows[key], pal) : chicken[key];
        set[key].head = heads[key];
      }
      characters[id] = set;
      portraits[id] = upscale(set.idle1.right, 4).toDataURL();
    }

    const seed1 = makeSprite(SEED_1);
    const heart = makeSprite(HEART_ITEM);
    const iconCanvases = {
      glide: makeSprite(ICON_GLIDE),
      peck: makeSprite(ICON_PECK),
      kick: makeSprite(ICON_KICK),
      dash: makeSprite(ICON_DASH),
      doublejump: makeSprite(ICON_DOUBLEJUMP),
      pound: makeSprite(ICON_POUND),
      armor: makeSprite(ICON_ARMOR),
      heart: padCanvas(heart, 16, 16),
      maxhp: padCanvas(makeSprite(ICON_MAXHP), 16, 16),
      seed: padCanvas(seed1, 16, 16),
      shield: makeSprite(ICON_SHIELD, SHIELD_PAL),
      magnet: makeSprite(ICON_MAGNET),
    };
    const icons = {};
    for (const key of Object.keys(iconCanvases)) icons[key] = iconCanvases[key].toDataURL();

    return {
      chicken,
      chickenHeads: heads,
      characters,
      portraits,
      helmet: [
        buildDirectional(HELMET_1),
        buildDirectional(HELMET_2),
        buildDirectional(HELMET_3),
      ],
      beetle: {
        walk1: buildDirectional(BEETLE_1),
        walk2: buildDirectional(BEETLE_2),
      },
      armored: {
        walk1: buildDirectional(ARMORED_1),
        walk2: buildDirectional(ARMORED_2),
      },
      crow: {
        fly1: buildDirectional(CROW_1),
        fly2: buildDirectional(CROW_2),
      },
      rat: {
        walk1: buildDirectional(RAT_1, RAT_PAL),
        walk2: buildDirectional(RAT_2, RAT_PAL),
      },
      seed1,
      seed2: makeSprite(SEED_2),
      heart,
      goldenEgg: makeSprite(GOLDEN_EGG),
      iconCanvases,
      icons,
    };
  }

  global.GameSprites = {
    createSprites,
    makeSprite,
    upscale,
    PALETTE,
  };
})(typeof window !== 'undefined' ? window : globalThis);

import {SMOKE_STYLES,SMOKE_MULTI,SMOKE_REAL,SMOKE_ADV} from './border-smoke.js';
import {EXPANSION_CATALOG} from './cosmetics-expansion-catalog.js';
import {WAVE_CATALOG,DOTA_CATALOG,ENSO_CATALOG,WAVE2_CATALOG,WAVE3_CATALOG,WAVE3_LIVE,BLACK_SMOKE_CATALOG} from './cosmetics-wave-catalog.js';
import {ARCANA_TOOLS,LIVING_BORDERS} from './cosmetics-arcana-catalog.js';
// Approved collection. Edit rarity here to change future drops.
export const CATALOG = [
  {
    "id": "copper",
    "name": "Copper",
    "rarity": "common",
    "a": "#efb382",
    "b": "#78452b",
    "texture": "metal",
    "description": "Warm copper with a polished bevel.",
    "type": "border",
    "symbol": "",
    "key": "border:copper"
  },
  {
    "id": "slate",
    "name": "Slate",
    "rarity": "common",
    "a": "#8394a3",
    "b": "#263746",
    "texture": "stone",
    "description": "Smooth dark stone with a softly polished edge.",
    "type": "border",
    "symbol": "",
    "key": "border:slate"
  },
  {
    "id": "ivory",
    "name": "Ivory",
    "rarity": "rare",
    "a": "#f6eed6",
    "b": "#a99871",
    "texture": "carved",
    "description": "Polished ivory with a fine gold keyline.",
    "type": "border",
    "symbol": "◇",
    "key": "border:ivory"
  },
  {
    "id": "midnight",
    "name": "Midnight",
    "rarity": "common",
    "a": "#57628d",
    "b": "#11142b",
    "texture": "metal",
    "description": "Deep blue metal with a silver edge.",
    "type": "border",
    "symbol": "",
    "key": "border:midnight"
  },
  {
    "id": "moss",
    "name": "Moss",
    "rarity": "common",
    "a": "#a0bf77",
    "b": "#36523a",
    "texture": "stone",
    "description": "Muted green stone with a soft reflective bevel.",
    "type": "border",
    "symbol": "",
    "key": "border:moss"
  },
  {
    "id": "crimson",
    "name": "Crimson",
    "rarity": "common",
    "a": "#fb6876",
    "b": "#7d182f",
    "texture": "metal",
    "description": "Rich red enamel over a metal frame.",
    "type": "border",
    "symbol": "",
    "key": "border:crimson"
  },
  {
    "id": "white",
    "name": "White",
    "rarity": "rare",
    "a": "#ffffff",
    "b": "#b8bec8",
    "texture": "enamel",
    "description": "Clean white enamel with a soft silver bevel.",
    "type": "border",
    "symbol": "◇",
    "key": "border:white"
  },
  {
    "id": "black",
    "name": "Black",
    "rarity": "rare",
    "a": "#51535d",
    "b": "#111218",
    "texture": "enamel",
    "description": "Glossy black with a readable charcoal highlight.",
    "type": "border",
    "symbol": "◇",
    "key": "border:black"
  },
  {
    "id": "sky",
    "name": "Sky Blue",
    "rarity": "common",
    "a": "#c3edff",
    "b": "#5fadd7",
    "texture": "enamel",
    "description": "Light blue enamel with a soft, cool highlight.",
    "type": "border",
    "symbol": "",
    "key": "border:sky"
  },
  {
    "id": "teal",
    "name": "Teal",
    "rarity": "common",
    "a": "#76dfd4",
    "b": "#19796f",
    "texture": "enamel",
    "description": "Deep teal with a simple glossy finish.",
    "type": "border",
    "symbol": "",
    "key": "border:teal"
  },
  {
    "id": "mint",
    "name": "Mint",
    "rarity": "common",
    "a": "#d0ffe7",
    "b": "#69bba1",
    "texture": "enamel",
    "description": "Pale mint with a clean reflective edge.",
    "type": "border",
    "symbol": "",
    "key": "border:mint"
  },
  {
    "id": "lime",
    "name": "Lime",
    "rarity": "common",
    "a": "#dbf58d",
    "b": "#82a43c",
    "texture": "enamel",
    "description": "Fresh yellow-green with a soft highlight.",
    "type": "border",
    "symbol": "",
    "key": "border:lime"
  },
  {
    "id": "yellow",
    "name": "Yellow",
    "rarity": "common",
    "a": "#fff09a",
    "b": "#c4a135",
    "texture": "enamel",
    "description": "Warm yellow enamel with a clean golden edge.",
    "type": "border",
    "symbol": "",
    "key": "border:yellow"
  },
  {
    "id": "pink",
    "name": "Pink",
    "rarity": "common",
    "a": "#ffbbdd",
    "b": "#c36591",
    "texture": "enamel",
    "description": "Soft pink enamel with a pale reflective edge.",
    "type": "border",
    "symbol": "",
    "key": "border:pink"
  },
  {
    "id": "purple",
    "name": "Purple",
    "rarity": "common",
    "a": "#d0afff",
    "b": "#7646b4",
    "texture": "enamel",
    "description": "A rich violet base with a smooth lavender highlight.",
    "type": "border",
    "symbol": "",
    "key": "border:purple"
  },
  {
    "id": "rubygloss",
    "name": "Ruby Gloss",
    "rarity": "rare",
    "a": "#ffd1d7",
    "b": "#9f174b",
    "texture": "lacquer",
    "description": "Deep ruby lacquer with a broad pearl-white reflection.",
    "type": "border",
    "symbol": "◇",
    "key": "border:rubygloss"
  },
  {
    "id": "sapphiregloss",
    "name": "Sapphire Gloss",
    "rarity": "rare",
    "a": "#d2ecff",
    "b": "#2350b7",
    "texture": "lacquer",
    "description": "Rich sapphire lacquer with a flowing silver-blue reflection.",
    "type": "border",
    "symbol": "◇",
    "key": "border:sapphiregloss"
  },
  {
    "id": "amethystgloss",
    "name": "Amethyst Gloss",
    "rarity": "rare",
    "a": "#f1dbff",
    "b": "#8735b1",
    "texture": "lacquer",
    "description": "Luminous amethyst with a smooth, glassy pink reflection.",
    "type": "border",
    "symbol": "◇",
    "key": "border:amethystgloss"
  },
  {
    "id": "emeraldgloss",
    "name": "Emerald Gloss",
    "rarity": "rare",
    "a": "#d0ffdf",
    "b": "#167b58",
    "texture": "lacquer",
    "description": "Deep emerald lacquer with a bright mint reflection.",
    "type": "border",
    "symbol": "◇",
    "key": "border:emeraldgloss"
  },
  {
    "id": "runes",
    "name": "Runic Stone",
    "rarity": "rare",
    "a": "#bca1fc",
    "b": "#45405c",
    "texture": "runes",
    "description": "A violet glow with a single subtle rune.",
    "type": "border",
    "symbol": "ᛟ",
    "key": "border:runes"
  },
  {
    "id": "ember",
    "name": "Emberforge",
    "rarity": "rare",
    "a": "#ffc865",
    "b": "#bd391d",
    "texture": "ember",
    "description": "Hot orange metal with glowing embers.",
    "type": "border",
    "symbol": "✧",
    "key": "border:ember"
  },
  {
    "id": "jade",
    "name": "Jade Relic",
    "rarity": "common",
    "a": "#a9efd0",
    "b": "#287463",
    "texture": "carved",
    "description": "Carved jade with a ceremonial gold keyline.",
    "type": "border",
    "symbol": "",
    "key": "border:jade"
  },
  {
    "id": "gold",
    "name": "Royal Gold",
    "rarity": "rare",
    "a": "#fff0a3",
    "b": "#ae791c",
    "texture": "carved",
    "description": "Polished gold with a fine ceremonial keyline.",
    "type": "border",
    "symbol": "♛",
    "key": "border:gold"
  },
  {
    "id": "aurora",
    "name": "Aurora",
    "rarity": "epic",
    "a": "#a4ffe9",
    "b": "#8c5cce",
    "texture": "aurora",
    "description": "Green and violet light ribbons drift around the edge.",
    "type": "border",
    "symbol": "✧",
    "key": "border:aurora"
  },
  {
    "id": "chains",
    "name": "Spectral Chains",
    "rarity": "rare",
    "a": "#b9d6ff",
    "b": "#514374",
    "texture": "chains",
    "description": "Smooth spectral silver with a fine ghostly keyline.",
    "type": "border",
    "symbol": "∞",
    "key": "border:chains"
  },
  {
    "id": "vines",
    "name": "Living Vines",
    "rarity": "rare",
    "a": "#cbeb81",
    "b": "#347547",
    "texture": "vines",
    "description": "A luminous green frame with a subtle leaf flourish.",
    "type": "border",
    "symbol": "❧",
    "key": "border:vines"
  },
  {
    "id": "rainbow",
    "name": "Rainbow Chrome",
    "rarity": "epic",
    "a": "#ffbcfb",
    "b": "#67e0e6",
    "texture": "rainbow",
    "description": "A flowing spectrum with a bright chrome bevel.",
    "type": "border",
    "symbol": "✦",
    "key": "border:rainbow"
  },
  {
    "id": "platinum",
    "name": "Liquid Platinum",
    "rarity": "epic",
    "a": "#f3faff",
    "b": "#707c91",
    "texture": "platinum",
    "description": "A mirror-polished silver frame with soft liquid highlights.",
    "type": "border",
    "symbol": "◇",
    "key": "border:platinum"
  },
  {
    "id": "rose",
    "name": "Rose Gold",
    "rarity": "epic",
    "a": "#ffd8ca",
    "b": "#a65268",
    "texture": "rose",
    "description": "Warm rose-gold metal with a glossy pearl reflection.",
    "type": "border",
    "symbol": "❦",
    "key": "border:rose"
  },
  {
    "id": "pearl",
    "name": "Pearlescent",
    "rarity": "epic",
    "a": "#fff7df",
    "b": "#b293dc",
    "texture": "pearl",
    "description": "Cream, lavender, and mint shift softly around a luminous frame.",
    "type": "border",
    "symbol": "✧",
    "key": "border:pearl"
  },
  {
    "id": "solar",
    "name": "Solar Flare",
    "rarity": "epic",
    "a": "#fff6ab",
    "b": "#ef791e",
    "texture": "solar",
    "description": "Golden light blooms around smooth, glowing metal.",
    "type": "border",
    "symbol": "☼",
    "key": "border:solar"
  },
  {
    "id": "moon",
    "name": "Moonlit Chrome",
    "rarity": "epic",
    "a": "#d5ecff",
    "b": "#5366b4",
    "texture": "moon",
    "description": "A cool chrome edge with flowing blue-white reflections.",
    "type": "border",
    "symbol": "☾",
    "key": "border:moon"
  },
  {
    "id": "opalescent",
    "name": "Opalescent Halo",
    "rarity": "legendary",
    "a": "#c6ffee",
    "b": "#f6baff",
    "texture": "opalescent",
    "description": "A luminous opal spectrum with a soft halo and no hard facets.",
    "type": "border",
    "symbol": "✦",
    "key": "border:opalescent"
  },
  {
    "id": "satin",
    "name": "Satin",
    "rarity": "common",
    "description": "A soft diagonal sheen.",
    "type": "finish",
    "key": "finish:satin"
  },
  {
    "id": "paper",
    "name": "Paper Grain",
    "rarity": "common",
    "description": "Fine paper fibers and a printed surface.",
    "type": "finish",
    "key": "finish:paper"
  },
  {
    "id": "metallic",
    "name": "Metallic Sheen",
    "rarity": "common",
    "description": "Silver bands catch the light.",
    "type": "finish",
    "key": "finish:metallic"
  },
  {
    "id": "sparkle",
    "name": "Soft Sparkle",
    "rarity": "common",
    "description": "Sparse warm flecks across the art.",
    "type": "finish",
    "key": "finish:sparkle"
  },
  {
    "id": "holo",
    "name": "Holo Sweep",
    "rarity": "rare",
    "description": "A moving rainbow reflection follows your tilt.",
    "type": "finish",
    "key": "finish:holo"
  },
  {
    "id": "glitch",
    "name": "Glitch Pulse",
    "rarity": "rare",
    "description": "Brief scan-line distortion and neon flashes.",
    "type": "finish",
    "key": "finish:glitch"
  },
  {
    "id": "ghost",
    "name": "Ghost Shimmer",
    "rarity": "rare",
    "description": "Pale spectral light rolls across the hero.",
    "type": "finish",
    "key": "finish:ghost"
  },
  {
    "id": "inferno",
    "name": "Immersive Inferno",
    "rarity": "legendary",
    "description": "Rising embers and a fiery atmosphere behind the hero.",
    "type": "finish",
    "key": "finish:inferno"
  },
  {
    "id": "blizzard",
    "name": "Immersive Blizzard",
    "rarity": "legendary",
    "description": "Layered falling snow and icy light.",
    "type": "finish",
    "key": "finish:blizzard"
  },
  {
    "id": "voidstorm",
    "name": "Immersive Void",
    "rarity": "legendary",
    "description": "Violet shards spiral through a pulsing pocket of darkness.",
    "type": "finish",
    "key": "finish:voidstorm"
  },
  {
    "id": "sandstorm",
    "name": "Immersive Dust Storm",
    "rarity": "legendary",
    "description": "Layered sand and glowing grit tear sideways across the card.",
    "type": "finish",
    "key": "finish:sandstorm"
  },
  {
    "id": "cosmic",
    "name": "Cosmic Depths",
    "rarity": "legendary",
    "description": "Orbital stars and a glowing nebula with parallax.",
    "type": "finish",
    "key": "finish:cosmic"
  },
  {
    "id": "pearlglaze",
    "name": "Pearl Glaze",
    "rarity": "common",
    "description": "A translucent pearl glow that leaves the hero clear.",
    "type": "finish",
    "key": "finish:pearlglaze"
  },
  {
    "id": "rainbowveil",
    "name": "Rainbow Veil",
    "rarity": "rare",
    "description": "A soft, flowing rainbow reflection without geometric tiles.",
    "type": "finish",
    "key": "finish:rainbowveil"
  },
  {
    "id": "goldust",
    "name": "Gold Dust",
    "rarity": "epic",
    "description": "Fine gold lights twinkle over a warm, subtle reflection.",
    "type": "finish",
    "key": "finish:goldust"
  },
  {
    "id": "starlight",
    "name": "Starlight Holo",
    "rarity": "rare",
    "description": "A cool holographic halo with gently shimmering stars.",
    "type": "finish",
    "key": "finish:starlight"
  },
  {
    "id": "silver-ink",
    "name": "Silver Ink",
    "rarity": "rare",
    "description": "A fluid silver signature with a fine handwritten underline.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:silver-ink"
  },
  {
    "id": "gold-ink",
    "name": "Gold Ink",
    "rarity": "rare",
    "description": "Warm gold lettering with a loose handwritten stroke.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:gold-ink"
  },
  {
    "id": "brush-ink",
    "name": "Brush Ink",
    "rarity": "rare",
    "description": "A bold white marker signature with a quick sweeping underline.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:brush-ink"
  },
  {
    "id": "violet-ink",
    "name": "Violet Ink",
    "rarity": "rare",
    "description": "A delicate violet signature with a soft light-catching edge.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:violet-ink"
  },
  {
    "id": "gold-foil",
    "name": "Gold Foil",
    "rarity": "epic",
    "description": "Reflective gold foil flows through a cursive signature.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:gold-foil"
  },
  {
    "id": "neon-script",
    "name": "Neon Script",
    "rarity": "epic",
    "description": "Electric cyan handwriting with a gentle neon halo.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:neon-script"
  },
  {
    "id": "rose-foil",
    "name": "Rose Foil",
    "rarity": "epic",
    "description": "A slanted rose-gold signature with pearly foil reflections.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:rose-foil"
  },
  {
    "id": "spectral-script",
    "name": "Spectral Script",
    "rarity": "epic",
    "description": "Fine mint-white lettering with a ghostly glow.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:spectral-script"
  },
  {
    "id": "rainbow-signature",
    "name": "Rainbow Signature",
    "rarity": "legendary",
    "description": "A flowing holographic spectrum moves through your signature.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:rainbow-signature"
  },
  {
    "id": "starlit-signature",
    "name": "Starlit Signature",
    "rarity": "legendary",
    "description": "A silver-lavender autograph with twinkling star accents.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:starlit-signature"
  },
  {
    "id": "solar-signature",
    "name": "Solar Signature",
    "rarity": "legendary",
    "description": "Glowing golden handwriting crowned by a tiny sun.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:solar-signature"
  },
  {
    "id": "ancient-signature",
    "name": "Ancient Signature",
    "rarity": "legendary",
    "description": "Opalescent lettering with a floating rune and luminous underline.",
    "type": "autograph",
    "flourish": "simple",
    "rough": false,
    "key": "autograph:ancient-signature"
  },
  {
    "id": "speed-scribble",
    "name": "Speed Scribble",
    "rarity": "legendary",
    "flourish": "scribble",
    "rough": true,
    "description": "Fast, crooked lettering with a double backstroke and an oversized first letter.",
    "type": "autograph",
    "key": "autograph:speed-scribble"
  },
  {
    "id": "loop-tag",
    "name": "Loop Tag",
    "rarity": "rare",
    "flourish": "loop",
    "rough": true,
    "description": "A looping autograph with a wide opening flourish and a long trailing stroke.",
    "type": "autograph",
    "key": "autograph:loop-tag"
  },
  {
    "id": "kana-brush",
    "name": "Ink Sweep",
    "rarity": "rare",
    "flourish": "brush",
    "description": "Expressive brush lettering with a dry-ink sweep. ",
    "type": "autograph",
    "rough": false,
    "key": "autograph:kana-brush"
  },
  {
    "id": "ronin-stroke",
    "name": "Ronin Stroke",
    "rarity": "epic",
    "flourish": "slash",
    "rough": true,
    "description": "Bold Expressive lettering crossed by a long silver blade stroke. ",
    "type": "autograph",
    "key": "autograph:ronin-stroke"
  },
  {
    "id": "hangul-pulse",
    "name": "Pulse Tag",
    "rarity": "epic",
    "flourish": "scribble",
    "description": "Loose Expressive brush lettering with electric pink highlights. ",
    "type": "autograph",
    "rough": false,
    "key": "autograph:hangul-pulse"
  },
  {
    "id": "graffiti-tag",
    "name": "Graffiti Tag",
    "rarity": "epic",
    "flourish": "scribble",
    "rough": true,
    "description": "A chunky street tag with a neon outline, crooked letters, and scribbled underlines.",
    "type": "autograph",
    "key": "autograph:graffiti-tag"
  },
  {
    "id": "crown-tag",
    "name": "Crown Tag",
    "rarity": "epic",
    "flourish": "crown",
    "rough": true,
    "description": "A sweeping gold signature crowned by an original hand-drawn crown.",
    "type": "autograph",
    "key": "autograph:crown-tag"
  },
  {
    "id": "orbit-tag",
    "name": "Orbit Tag",
    "rarity": "legendary",
    "flourish": "orbit",
    "description": "Holographic handwriting wrapped in thin luminous orbits and little star marks.",
    "type": "autograph",
    "rough": false,
    "key": "autograph:orbit-tag"
  },
  {
    "id": "phoenix-stroke",
    "name": "Phoenix Stroke",
    "rarity": "legendary",
    "flourish": "phoenix",
    "description": "Rose-gold calligraphy with wing-like strokes and a shimmering ink trail.",
    "type": "autograph",
    "rough": false,
    "key": "autograph:phoenix-stroke"
  },
  {
    "id": "japanese",
    "key": "translation:japanese",
    "name": "Katakana Signature",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that renders your name phonetically in Japanese katakana. Works with any collected signature style.",
    "preview": "Fav → ファヴ"
  },
  {
    "id": "hiragana",
    "key": "translation:hiragana",
    "name": "Hiragana Signature",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that renders your name phonetically in soft, rounded Japanese hiragana.",
    "preview": "Fav → ふぁゔ"
  },
  {
    "id": "kanji",
    "key": "translation:kanji",
    "name": "Kanji Brush",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that spells your name in kanji, one character per sound, the way Japanese ateji names are written.",
    "preview": "Fav → 芭舞"
  },
  {
    "id": "cyrillic",
    "key": "translation:cyrillic",
    "name": "Cyrillic Etching",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that recasts your name as a bold Cyrillic-style phonetic inscription. Choose lower or upper case.",
    "preview": "Fav → фав"
  },
  {
    "id": "greek",
    "key": "translation:greek",
    "name": "Olympian Script",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that renders your name in a monumental Greek-inspired alphabet. Choose lower or upper case.",
    "preview": "Fav → φαβ"
  },
  {
    "id": "runic",
    "key": "translation:runic",
    "name": "Runic Inscription",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that carves your name into an Elder Futhark-inspired runic rendering.",
    "preview": "Fav → ᚠᚨᚹ"
  },
  {
    "id": "korean",
    "key": "translation:korean",
    "name": "Hangul Brushwork",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that sounds your name out in Korean Hangul syllable blocks.",
    "preview": "Fav → 파브"
  },
  {
    "id": "chinese",
    "key": "translation:chinese",
    "name": "Hanzi Seal",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that renders your name with the characters used to transliterate names into Chinese.",
    "preview": "Fav → 法夫"
  },
  {
    "id": "thai",
    "key": "translation:thai",
    "name": "Thai Script",
    "type": "translation",
    "rarity": "legendary",
    "description": "A legendary modifier that sounds your name out in flowing Thai script.",
    "preview": "Fav → ฟัฟ"
  },
  {
    "id": "fx-cosmic",
    "name": "Cosmic Waves",
    "rarity": "epic",
    "a": "#4a5cff",
    "b": "#7b3fd6",
    "texture": "fx-cosmic",
    "description": "Indigo, cyan and violet colour sweeps round the frame.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-cosmic"
  },
  {
    "id": "fx-rain",
    "name": "Rain",
    "rarity": "rare",
    "a": "#5b86c4",
    "b": "#17223f",
    "texture": "fx-rain",
    "description": "Thin streaks of rain fall down a storm-blue frame.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-rain"
  },
  {
    "id": "fx-storm",
    "name": "Rain Storm",
    "rarity": "epic",
    "a": "#3d5c9a",
    "b": "#0b1124",
    "texture": "fx-storm",
    "description": "Heavy rain on a dark frame, with the odd flash of lightning.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-storm"
  },
  {
    "id": "fx-water",
    "name": "Water Waves",
    "rarity": "epic",
    "a": "#1fb4e0",
    "b": "#0a2f78",
    "texture": "fx-water",
    "description": "Crests roll along a deep blue frame.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-water"
  },
  {
    "id": "fx-tide",
    "name": "Tidal",
    "rarity": "epic",
    "a": "#1a9fd4",
    "b": "#0b4fa0",
    "texture": "fx-tide",
    "description": "Bands of deep blue water rolling in.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-tide"
  },
  {
    "id": "fx-bolt",
    "name": "Lightning",
    "rarity": "legendary",
    "a": "#5b7cff",
    "b": "#141a55",
    "texture": "fx-bolt",
    "description": "A bright arc races across a dark frame and flickers.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-bolt"
  },
  {
    "id": "fx-ethereal",
    "name": "Ethereal",
    "rarity": "legendary",
    "a": "#9fe8ff",
    "b": "#b9a8ff",
    "texture": "fx-ethereal",
    "description": "A pale, ghostly frame that glows and fades.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-ethereal"
  },
  {
    "id": "fx-dragon",
    "name": "Dragon Scale",
    "rarity": "epic",
    "a": "#d9b445",
    "b": "#1c4f2c",
    "texture": "fx-dragon",
    "description": "Green and gold scales with a breathing glow.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-dragon"
  },
  {
    "id": "fx-death",
    "name": "Death",
    "rarity": "legendary",
    "a": "#8f4fd6",
    "b": "#14081f",
    "texture": "fx-death",
    "description": "Black and violet smoke with a cold pulse.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-death"
  },
  {
    "id": "fx-ember",
    "name": "Ember Guard",
    "rarity": "legendary",
    "a": "#ff6a1a",
    "b": "#3a0c06",
    "texture": "fx-ember",
    "description": "A burning frame with sparks climbing up it.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-ember"
  },
  {
    "id": "fx-refract",
    "name": "Refraction",
    "rarity": "legendary",
    "a": "#6ac8ff",
    "b": "#ffd86a",
    "texture": "fx-refract",
    "description": "A prismatic edge that shifts through the spectrum.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-refract"
  },
  {
    "id": "fx-astral",
    "name": "Astral Shield",
    "rarity": "legendary",
    "a": "#9d6bff",
    "b": "#2a0f6a",
    "texture": "fx-astral",
    "description": "Violet and cyan light racing round, pulsing like a shield.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-astral"
  },
  {
    "id": "fx-leaf",
    "name": "Leaf Drift",
    "rarity": "epic",
    "a": "#6fd04a",
    "b": "#14401c",
    "texture": "fx-leaf",
    "description": "A green frame with leaves drifting along it.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-leaf"
  },
  {
    "id": "fx-rot",
    "name": "Rot Cloud",
    "rarity": "legendary",
    "a": "#8fb02a",
    "b": "#1a2406",
    "texture": "fx-rot",
    "description": "Murky green with bubbles rising through it.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-rot"
  },
  {
    "id": "fx-frost",
    "name": "Frost",
    "rarity": "legendary",
    "a": "#9fe0ff",
    "b": "#4a8fd8",
    "texture": "fx-frost",
    "description": "A crystalline ice edge that glints.",
    "type": "border",
    "symbol": "",
    "key": "border:fx-frost"
  },
  {
    "id": "fx-drift",
    "name": "Cosmic Drift",
    "rarity": "rare",
    "description": "A slow nebula with twinkling stars.",
    "type": "finish",
    "key": "finish:fx-drift"
  },
  {
    "id": "fx-sheen",
    "name": "Aurora Sheen",
    "rarity": "rare",
    "description": "One bright band of colour sweeps across the card.",
    "type": "finish",
    "key": "finish:fx-sheen"
  },
  {
    "id": "fx-rain",
    "name": "Rainfall",
    "rarity": "legendary",
    "description": "Steady drops fall past the art.",
    "type": "finish",
    "key": "finish:fx-rain"
  },
  {
    "id": "fx-downpour",
    "name": "Downpour",
    "rarity": "legendary",
    "description": "Dense slanted rain with flashes of lightning.",
    "type": "finish",
    "key": "finish:fx-downpour"
  },
  {
    "id": "fx-mist",
    "name": "Rain Mist",
    "rarity": "legendary",
    "description": "Fine drizzle through drifting fog.",
    "type": "finish",
    "key": "finish:fx-mist"
  },
  {
    "id": "fx-waves",
    "name": "Waves",
    "rarity": "epic",
    "description": "Layered swells rising and falling.",
    "type": "finish",
    "key": "finish:fx-waves"
  },
  {
    "id": "fx-clouds",
    "name": "Clouds",
    "rarity": "legendary",
    "description": "Soft cloud banks drift past.",
    "type": "finish",
    "key": "finish:fx-clouds"
  },
  {
    "id": "fx-lightning",
    "name": "Storm Bolts",
    "rarity": "legendary",
    "description": "Forked bolts strike with a flash across the sky.",
    "type": "finish",
    "key": "finish:fx-lightning"
  },
  {
    "id": "fx-ethereal",
    "name": "Ethereal Motes",
    "rarity": "legendary",
    "description": "Pale ghost lights float up through a cold glow.",
    "type": "finish",
    "key": "finish:fx-ethereal"
  },
  {
    "id": "fx-smoke",
    "name": "Death Smoke",
    "rarity": "legendary",
    "description": "Dark violet smoke rising and curling.",
    "type": "finish",
    "key": "finish:fx-smoke"
  },
  {
    "id": "fx-leaf",
    "name": "Leaf Drift",
    "rarity": "legendary",
    "description": "Leaves tumble past the card.",
    "type": "finish",
    "key": "finish:fx-leaf"
  },
  {
    "id": "fx-rot",
    "name": "Rot Cloud",
    "rarity": "legendary",
    "description": "Sickly green gas drifts upward.",
    "type": "finish",
    "key": "finish:fx-rot"
  }
];
CATALOG.push(...EXPANSION_CATALOG,...WAVE_CATALOG,...DOTA_CATALOG,...ENSO_CATALOG,...WAVE2_CATALOG);
// The November 3 wave is local-only until WAVE3_LIVE: on 127.0.0.1/localhost it drops, equips and renders like any item.
const loopback=['127.0.0.1','localhost','[::1]'].includes(globalThis.location?.hostname);
if(WAVE3_LIVE||loopback)CATALOG.push(...WAVE3_CATALOG);
CATALOG.push(...BLACK_SMOKE_CATALOG);
CATALOG.push(...LIVING_BORDERS,...ARCANA_TOOLS);
// One-off items made for a single player. drops:false keeps them out of every pack; Fav hands them out with an item gift.
// Local only until PERSONAL_LIVE.
export const PERSONAL_LIVE=false;
export const PERSONAL_CATALOG=[
  {id:'fx-brown-wisp',name:'Brown Wisp',rarity:'legendary',a:'#c8925a',b:'#24120a',texture:'fx-brown-sand',smoke:'crosswind',
    description:'Brown sand blowing in off the left of the frame, drifting across the card and trailing off the right. Made for Brown.',type:'border',symbol:'',key:'border:fx-brown-wisp',drops:false},
];
if(PERSONAL_LIVE||loopback)CATALOG.push(...PERSONAL_CATALOG);
// Living effects (lib/border-smoke.js): every smoke style as a border, a finish and a signature modifier
// (type `namefx`: the signature drawn in that effect, stacking with the language modifiers), drawn in WebGL
// by lib/smoke-fx.js. Live legendaries since 2026-11-12: they drop from packs and sell in the shop.
export const SMOKE_LIVE=true;
const SMOKE_ALL={...SMOKE_STYLES,...SMOKE_MULTI,...SMOKE_REAL,...SMOKE_ADV};
export const SMOKE_CATALOG=Object.entries(SMOKE_ALL).flatMap(([id,v])=>{
  const base={rarity:'legendary',description:v.blurb,smoke:id};
  return [
    // Arc Lightning became a living border (works over any border); its border item stays for anyone who has it.
    {...base,id:`smoke-${id}`,name:`${v.name} Border`,type:'border',key:`border:smoke-${id}`,a:v.colors[2],b:v.colors[0],texture:'metal',symbol:'',...(id==='arcs'?{drops:false}:{})},
    {...base,id:`smoke-${id}`,name:`${v.name} Lettering`,type:'namefx',key:`namefx:smoke-${id}`,a:v.colors[2],b:v.colors[1],
      description:`${v.blurb} Your signature is drawn in it; works with any signature style and language modifier.`},
    {...base,id:`smoke-${id}`,name:`${v.name} Finish`,type:'finish',key:`finish:smoke-${id}`},
  ];
});
if(SMOKE_LIVE||loopback)CATALOG.push(...SMOKE_CATALOG);
// Personal items can be drawn by a smoke style too (Brown Wisp is the Crosswind sand border).
export const smokeStyleOf=(type,id)=>typeof id!=='string'?null:(id.startsWith('smoke-')?SMOKE_CATALOG:PERSONAL_CATALOG).find(i=>i.key===`${type}:${id}`)?.smoke??null;
export const PEN_MARKS = {
  "simple": [
    "M55 65 Q145 85 260 53"
  ],
  "scribble": [
    "M18 61 Q113 80 274 49",
    "M27 75 Q135 40 259 71",
    "M83 80 Q169 75 233 56"
  ],
  "loop": [
    "M67 58 C-6 85 4 -8 65 2 C97 8 26 70 18 74 C86 52 188 85 281 49"
  ],
  "brush": [
    "M17 67 Q130 73 277 53",
    "M26 70 Q121 75 251 60"
  ],
  "seal": [
    "M246 55 L266 55 L266 77 L246 77 Z",
    "M251 60 L261 71 M261 60 L251 71"
  ],
  "slash": [
    "M8 79 Q155 33 291 50",
    "M28 84 L272 48"
  ],
  "crown": [
    "M115 10 L111 0 L127 7 L137 -1 L147 7 L163 0 L159 12 Z",
    "M32 71 Q164 87 274 47"
  ],
  "dragon": [
    "M12 70 C33 21 13 10 42 3 C74 -2 56 53 28 52 C10 51 31 88 104 72 S231 85 283 40",
    "M252 48 L285 40 L269 61"
  ],
  "orbit": [
    "M22 59 C-9 16 243 -4 277 37 C320 88 67 105 22 59",
    "M26 62 C71 82 244 74 277 39"
  ],
  "sigil": [
    "M45 44 m-35 0 a35 35 0 1 0 70 0 a35 35 0 1 0 -70 0",
    "M8 44 L82 44 M45 7 L45 81",
    "M23 68 Q134 91 287 43"
  ],
  "phoenix": [
    "M148 72 Q89 16 12 14 Q35 42 77 46 Q41 43 22 51 Q72 75 148 72",
    "M148 72 Q225 11 290 16 Q275 42 230 45 Q269 43 281 53 Q224 75 148 72"
  ]
};
export const TIERS = ['common','rare','epic','legendary'];
export const PACK_ODDS = {common:69,rare:17,epic:10,legendary:4};
// Any card in any pack can instead be an arcana card (lib/cosmetics-engine.js): this fraction, above legendary.
// It climbs about 3x per pack rarity, normal and themed packs alike, up to 7.5% a card in a legendary pack
// (halved on 2026-11-12: arcanas were dropping too often).
export const ARCANA_ODDS_BY_TIER = {common:0.0025,rare:0.0075,epic:0.025,legendary:0.075};
export const ARCANA_ODDS = ARCANA_ODDS_BY_TIER.common;
// A pack's arcana chance per card, by its rarity ("epic", "epic:border").
export const arcanaOdds = pack => ARCANA_ODDS_BY_TIER[String(pack).split(':')[0]] ?? ARCANA_ODDS;
export const DEFAULT_EQUIPMENT = {border:'grey',finish:'none',autograph:'none',translation:'none',namefx:'none',text:'',x:50,y:60,size:15,rotation:-7,particleSpeed:100,particleAmount:100,borderSpeed:100};
export const itemByKey = key => CATALOG.find(item=>item.key===key);


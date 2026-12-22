// The ten halls of Rubiy: 10 galleries × 10 curated briefs = the first 100 works.
// Shared by the Worker (site, NFT metadata) and the studio engine (studio/paint.mjs).
// Every gallery becomes one ERC-1155 contract on Base; every work in it is one token id, a single NFT (1/1).
// Brief = [orientation, subject]: P portrait 3:4, L landscape 4:3, S square. Subjects are original scenes — no real
// persons, no brands, no copies of existing paintings.

import { EXTRA } from './langs.js';
import { LOC } from './locales/index.js';

export const SIZES = { P: [768, 1024], L: [1024, 768], S: [1024, 1024] }; // four 512² tiles each (Workers AI bills per tile)

export const GALLERIES = [
  {
    slug: 'alte-meister', hall: 'I', color: '#9a6b34', symbol: 'RBY1',
    name: { de: 'Alte Meister', en: 'Old Masters', fr: 'Maîtres anciens' },
    line: {
      de: 'Kerzenlicht, Firnis und die Stille der großen Ateliers – neue Werke im Geist der Renaissance und des Barock.',
      en: 'Candlelight, varnish and the hush of the great studios – new works in the spirit of the Renaissance and Baroque.',
      fr: 'Bougies, vernis et silence des grands ateliers – des œuvres nouvelles dans l’esprit de la Renaissance et du Baroque.',
    },
    style: 'an original oil painting in the tradition of the European Old Masters of the Renaissance and Baroque, chiaroscuro, glazed oil layers, rich umber and ochre, deep shadows, warm golden light',
    briefs: [
      ['P', 'a lute player in a candlelit Venetian chamber, velvet sleeves, a sleeping cat on the windowsill'],
      ['L', 'the harbour of a Flemish trading city at dawn, tall ships, merchants unloading crates of spices'],
      ['P', 'an astronomer at an open window with brass instruments, a starry night beyond the rooftops'],
      ['L', 'a grand banquet still life with silver ewers, peeled lemons, oysters and a pewter plate'],
      ['P', 'a young bookbinder in her workshop holding a freshly gilded book, soft north light'],
      ['L', 'a storm gathering over a Dutch polder with a windmill, tiny figures hurrying home along the dyke'],
      ['P', 'an old cartographer drawing a map of unknown islands by lamplight'],
      ['L', 'a Venetian masquerade on a balcony above the canal at dusk, lanterns and silk costumes'],
      ['P', 'a falconer with a hooded falcon in an autumn forest clearing'],
      ['S', 'a vanitas still life with an hourglass, a wilting tulip, a pocket watch and an unsealed letter'],
    ],
  },
  {
    slug: 'impressionen', hall: 'II', color: '#5f86a8', symbol: 'RBY2',
    name: { de: 'Impressionen', en: 'Impressions', fr: 'Impressions' },
    line: {
      de: 'Licht, das flimmert, Farbe, die atmet – der flüchtige Augenblick unter freiem Himmel.',
      en: 'Light that flickers, colour that breathes – the fleeting moment under an open sky.',
      fr: 'Une lumière qui vibre, une couleur qui respire – l’instant fugace en plein air.',
    },
    style: 'an original impressionist oil painting, broken colour, loose visible brushstrokes, plein-air light, shimmering atmosphere',
    briefs: [
      ['L', 'a Sunday picnic on a riverbank with parasols, rowing boats and dappled shade'],
      ['P', 'a rainy boulevard at night, gas lamps reflected on wet cobblestones, passers-by with umbrellas'],
      ['L', 'a lavender field in Provence at sunset with a lone cyclist on a dirt road'],
      ['P', 'a ballet rehearsal room, dancers resting by tall windows in soft afternoon light'],
      ['L', 'morning fog over a Norman fishing harbour with sailboats and gulls'],
      ['P', 'a flower market stall in spring with buckets of tulips and a smiling florist'],
      ['L', 'a snowy village street at twilight, warm glowing windows, a horse-drawn sleigh'],
      ['S', 'a café terrace on a summer evening with paper lanterns and clinking glasses'],
      ['L', 'a wheat harvest with haystacks under a golden late-summer sky'],
      ['P', 'a girl reading in a sunlit garden hammock under an apple tree'],
    ],
  },
  {
    slug: 'moderne', hall: 'III', color: '#c2502e', symbol: 'RBY3',
    name: { de: 'Moderne', en: 'Modern', fr: 'Modernes' },
    line: {
      de: 'Kubismus, Expressionismus, Art déco und Bauhaus – die Revolution der Formen, neu gemalt.',
      en: 'Cubism, Expressionism, Art Deco and Bauhaus – the revolution of form, painted anew.',
      fr: 'Cubisme, expressionnisme, Art déco et Bauhaus – la révolution des formes, repeinte.',
    },
    style: 'an original modernist painting of the early twentieth century avant-garde, bold design, strong colour, confident brushwork',
    briefs: [
      ['P', 'a cubist portrait of a jazz trumpeter in fractured planes of ochre and blue'],
      ['L', 'an expressionist city street at night with intense colours and angular figures'],
      ['P', 'an art deco painting of a sleek streamlined train racing through mountains, no lettering'],
      ['S', 'a Bauhaus composition of circles, squares and triangles in primary colours'],
      ['L', 'a fauvist Mediterranean coastline with wild, joyful, unnatural colours'],
      ['P', 'a futurist racing cyclist dissolving into lines of speed and motion'],
      ['L', 'a cubist still life with a guitar, a wine bottle and folded sheet music without notes'],
      ['P', 'a lonely dancer in a blue cabaret, expressionist and melancholic'],
      ['S', 'an art deco peacock with gold and emerald geometric feathers'],
      ['L', 'a precisionist cityscape of skyscrapers and water towers at sunrise'],
    ],
  },
  {
    slug: 'abstraktion', hall: 'IV', color: '#7a3b6e', symbol: 'RBY4',
    name: { de: 'Abstraktion', en: 'Abstraction', fr: 'Abstraction' },
    line: {
      de: 'Farbe als Klang, Form als Gefühl – Werke, die man nicht liest, sondern hört.',
      en: 'Colour as sound, form as feeling – works you do not read but listen to.',
      fr: 'La couleur comme un son, la forme comme une émotion – des œuvres que l’on écoute.',
    },
    style: 'an original abstract painting on canvas, sophisticated colour harmony, rich surface texture, gallery masterpiece',
    briefs: [
      ['P', 'a large colour field of deep ruby and gold horizontal bands with soft edges'],
      ['L', 'gestural abstract expressionism, energetic black strokes over cream and crimson'],
      ['S', 'hard-edge geometric abstraction in terracotta, sand and navy'],
      ['P', 'fluid marbled ink swirls in emerald with flakes of gold leaf'],
      ['L', 'an abstract landscape of horizon lines, mist and ochre light'],
      ['S', 'concentric circles in vibrating complementary colours, op-art rhythm'],
      ['P', 'textured impasto in white and silver with bold palette-knife ridges'],
      ['L', 'a visual symphony of rhythmic strokes in cobalt blue and tangerine'],
      ['S', 'a single red circle on raw textured linen crossed by a thin line of gold'],
      ['P', 'a cosmic abstraction of nebula-like pours in indigo, violet and copper'],
    ],
  },
  {
    slug: 'legenden', hall: 'V', color: '#b08d3c', symbol: 'RBY5',
    name: { de: 'Legenden & Mythen', en: 'Legends & Myths', fr: 'Légendes & Mythes' },
    line: {
      de: 'Drachen, Meerköniginnen und versunkene Städte – Sagen, die man an die Wand hängen kann.',
      en: 'Dragons, sea queens and sunken cities – tales you can hang on your wall.',
      fr: 'Dragons, reines des mers et cités englouties – des légendes à accrocher au mur.',
    },
    style: 'an original epic romantic oil painting of myth and legend, dramatic light, grand composition, rich detail',
    briefs: [
      ['L', 'a lone knight facing a sleeping dragon in a mountain cave filled with treasure'],
      ['P', 'a mermaid queen on a rock under a full moon, bioluminescent waves around her'],
      ['L', 'Viking longships sailing beneath shimmering northern lights'],
      ['P', 'a phoenix rising from flames above a ruined marble temple'],
      ['L', 'a legendary island city sinking into the sea at sunset'],
      ['P', 'a sorceress in an ancient library, books floating around her in golden light'],
      ['L', 'a griffin soaring over the towers of a medieval castle'],
      ['P', 'an ancient stag, guardian of the forest, with a crown of glowing leaves'],
      ['L', 'a sailor bound to the mast of his ship as he passes the singing sirens'],
      ['S', 'a golden fleece hanging in a sacred grove, guarded by a coiled serpent'],
    ],
  },
  {
    slug: 'heiterkeit', hall: 'VI', color: '#e0a33a', symbol: 'RBY6',
    name: { de: 'Heiterkeit', en: 'Whimsy', fr: 'Gaieté' },
    line: {
      de: 'Ehrwürdige Porträts mit einem Augenzwinkern – Kunst, die einen Raum lächeln lässt.',
      en: 'Dignified portraits with a wink – art that makes a room smile.',
      fr: 'Des portraits solennels avec un clin d’œil – l’art qui fait sourire une pièce.',
    },
    style: 'an original witty fine-art oil painting with humour, classical technique applied to a funny scene, charming and warm',
    briefs: [
      ['P', 'a portly cat in an eighteenth-century admiral’s uniform, formal portrait'],
      ['L', 'penguins holding a formal tea party on an iceberg'],
      ['P', 'a dachshund as a Renaissance nobleman with a ruffled lace collar'],
      ['L', 'frogs playing a string quartet on lily pads at dusk'],
      ['P', 'a sloth barista very slowly pouring latte art'],
      ['L', 'sheep sunbathing on a beach with sunglasses and striped umbrellas'],
      ['P', 'an owl professor lecturing a class of sleepy hedgehogs'],
      ['L', 'a gang of raccoons enjoying a midnight picnic in a formal garden'],
      ['S', 'a goldfish wearing a tiny crown, painted as a royal portrait'],
      ['P', 'a giraffe trying to squeeze into a tiny vintage car'],
    ],
  },
  {
    slug: 'landschaften', hall: 'VII', color: '#4f7d5a', symbol: 'RBY7',
    name: { de: 'Landschaften', en: 'Landscapes', fr: 'Paysages' },
    line: {
      de: 'Berge, Küsten und Wälder im romantischen Licht – Fenster in die Weite.',
      en: 'Mountains, coasts and forests in romantic light – windows onto the open world.',
      fr: 'Montagnes, côtes et forêts dans une lumière romantique – des fenêtres sur le large.',
    },
    style: 'an original romantic landscape oil painting, atmospheric perspective, luminous sky, masterful light',
    briefs: [
      ['L', 'an alpine lake at sunrise with mirror reflections and dark pines'],
      ['L', 'romantic sea cliffs with crashing waves and a lighthouse in storm light'],
      ['P', 'a misty forest path with sun rays falling between tall fir trees'],
      ['L', 'rolling Tuscan hills with rows of cypresses at golden hour'],
      ['L', 'a northern fjord with a small red cabin under a pastel sky'],
      ['P', 'a waterfall in a lush green ravine, romantic and wild'],
      ['L', 'desert dunes at dusk with the silhouette of a camel caravan'],
      ['L', 'an autumn vineyard on a river slope crowned by a castle'],
      ['P', 'a birch forest in winter with a red fox in the snow'],
      ['L', 'a moonlit seascape with a sailing ship on silver waves'],
    ],
  },
  {
    slug: 'stillleben', hall: 'VIII', color: '#a24a4a', symbol: 'RBY8',
    name: { de: 'Stillleben & Botanik', en: 'Still Life & Botanicals', fr: 'Natures mortes & Botanique' },
    line: {
      de: 'Blüten, Früchte und kostbare Dinge – das Schöne im Stillstand.',
      en: 'Blossoms, fruit and precious things – beauty held still.',
      fr: 'Fleurs, fruits et objets précieux – la beauté suspendue.',
    },
    style: 'an original still-life oil painting, exquisite detail, soft directional light, velvety dark background, refined palette',
    briefs: [
      ['P', 'peonies and roses in a porcelain vase with fallen petals on a marble ledge'],
      ['S', 'lemons, a silver knife and a glass of white wine on a stone table'],
      ['P', 'exotic orchids painted with the precision of a botanical study'],
      ['L', 'a breakfast still life with croissants, coffee and ripe figs'],
      ['S', 'sunflowers in a stoneware jug painted in bold, thick strokes'],
      ['P', 'hydrangeas and lavender in a blue glass jar by a window'],
      ['L', 'antique leather books, a quill and a candle still life'],
      ['S', 'pomegranates and grapes in a polished copper bowl'],
      ['P', 'wild meadow flowers in an old tin can, loose and modern'],
      ['L', 'sea shells, coral and a pearl necklace arranged on driftwood'],
    ],
  },
  {
    slug: 'portraets', hall: 'IX', color: '#6d5a8c', symbol: 'RBY9',
    name: { de: 'Porträts', en: 'Portraits', fr: 'Portraits' },
    line: {
      de: 'Gesichter, die es nie gab, und Geschichten, die bleiben – imaginäre Bildnisse.',
      en: 'Faces that never existed and stories that remain – imaginary portraits.',
      fr: 'Des visages qui n’ont jamais existé et des histoires qui demeurent – portraits imaginaires.',
    },
    style: 'an original fine-art portrait oil painting of an imaginary person, expressive brushwork, psychological depth, painterly background',
    briefs: [
      ['P', 'an elderly fisherman with a weathered face and a knitted cap'],
      ['P', 'a young woman in a 1920s beaded dress against an art deco backdrop'],
      ['P', 'a desert traveller with an indigo veil and silver jewellery'],
      ['P', 'a child holding a paper boat, gentle pastel tones'],
      ['P', 'a jazz singer in a smoky club under a single spotlight'],
      ['P', 'a woman in a velvet gown with a pearl hairnet in Renaissance style'],
      ['P', 'a ballet dancer tying the ribbons of her pointe shoes'],
      ['P', 'a gardener holding a basket of roses in morning light'],
      ['P', 'a violinist lost in music, eyes closed'],
      ['P', 'an old clockmaker examining a pocket watch through a loupe'],
    ],
  },
  {
    slug: 'traumwelten', hall: 'X', color: '#3f6fb0', symbol: 'RBY10',
    name: { de: 'Traumwelten', en: 'Dreamworlds', fr: 'Mondes oniriques' },
    line: {
      de: 'Wale am Sternenhimmel, Treppen zum Mond – surreale Welten zwischen Schlaf und Wachen.',
      en: 'Whales in the starry sky, stairs to the moon – surreal worlds between sleep and waking.',
      fr: 'Des baleines dans le ciel étoilé, des escaliers vers la lune – entre rêve et éveil.',
    },
    style: 'an original surreal dreamlike oil painting, poetic fantasy, luminous colour, meticulous detail',
    briefs: [
      ['P', 'a floating island with a waterfall pouring into the clouds'],
      ['L', 'a whale swimming through a starry sky above a sleeping town'],
      ['P', 'a spiral staircase rising from the sea to the moon'],
      ['L', 'a library whose books turn into birds flying out of the windows'],
      ['P', 'a hot-air balloon made of flowers drifting over a dreamy valley'],
      ['S', 'an hourglass containing a whole ocean with a tiny sailing ship'],
      ['L', 'a train crossing a bridge of rainbows above the clouds'],
      ['P', 'a tree hung with glowing lanterns instead of fruit in a blue night'],
      ['L', 'a city of glass domes under the sea lit by glowing jellyfish'],
      ['P', 'a lone door standing in a meadow, opening onto a galaxy'],
    ],
  },
];

// Languages the studio writes itself (title and story of every new work); see src/langs.js for the site's languages.
export const LANGS = ['de', 'en', 'fr'];
// Hall names and lines in the other languages: hand-written in src/locales/<lang>.js, English where missing.
for (const l of EXTRA) for (const g of GALLERIES) {
  const t = LOC[l]?.galleries?.[g.slug];
  g.name[l] = t?.[0] || g.name.en;
  g.line[l] = t?.[1] || g.line.en;
}
export const gallery = (slug) => GALLERIES.find((g) => g.slug === slug);
// brief key: "<slug>#<n>" (n = 1..10); later works invented by the engine use "<slug>+<n>"
export const briefKey = (slug, n) => `${slug}#${n}`;

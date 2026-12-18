/** One paper or presentation, shown on the home page's "DXKB Publications" and on the Publications page. */
export interface Publication {
  title: string;
  /** The paper's own page (external; opens in a new tab). */
  url: string;
  /** A path under `public/`. */
  image: string;
  description: string;
  authors: string;
  doi: string;
  year: number;
}

interface PublicationYear {
  year: number;
  publications: Publication[];
}

/**
 * Newest first, copied from the "What's New" list on the legacy dxkb.org home
 * page (`dxkb-web`'s `public/js/p3/updates.js`), which is hand-edited too;
 * until that site is retired, a new paper goes in both lists.
 */
export const dxkbPublications: readonly Publication[] = [
  {
    title:
      "Scalable Agentic Reasoning for Designing Biologics Targeting Intrinsically Disordered Proteins",
    url: "https://dl.acm.org/doi/10.1145/3815572.3815764",
    image: "/images/publications/idp-biologics.png",
    description:
      "Intrinsically disordered proteins (IDPs) represent crucial therapeutic targets due to their significant role in disease — approximately 80% of cancer-related proteins contain long disordered regions — but their lack of stable secondary/tertiary structures makes them “undruggable.”",
    authors:
      "Matthew Sinclair, Moeen Meigooni, Archit Vasan, Ozan Gokdemir, Xinran Lian, Heng Ma, Yadu Babuji, Alexander Brace, Khalid Hossain, Carlo Siebenschuh, Thomas Brettin, Kyle Chard, Christopher Henry, Daniel Schabacker, Venkatram Vishwanath, Rick Stevens, Ian Foster, Arvind Ramanathan",
    doi: "10.1145/3815572.3815764",
    year: 2025,
  },
  {
    title:
      "High-resolution in situ structures of hantavirus glycoprotein tetramers",
    url: "https://www.biorxiv.org/content/10.1101/2025.06.17.660152v1",
    image: "/images/publications/hantaviruses.jpg",
    description:
      "New World hantaviruses cause severe infections in humans, with case fatality rates approaching 40%. Previous structural studies have advanced our understanding of hantavirus glycoprotein architecture and function, however, the lack of high-resolution in situ structures of the glycoprotein tetramer and its lattice organization has limited mechanistic insights into viral assembly, entry, and antigenicity.",
    authors:
      "Luqiang Guo, Elizabeth McFadden, Megan M. Slough, E. Taylor Stone, Jacob Berrigan, Eva Mittler, Kiara Hatzakis, Troy Hinkley, Heather S. Kain, Zunlong Ke, Nikole L. Warner, Jesse H. Erasmus, Kartik Chandran, Jason S. McLellan",
    doi: "10.1101/2025.06.17.660152",
    year: 2025,
  },
  {
    title:
      "MProt-DPO: Breaking the ExaFLOPS Barrier for Multimodal Protein Design Workflows with Direct Preference Optimization",
    url: "https://ieeexplore.ieee.org/stamp/stamp.jsp?tp=&arnumber=10793126&tag=1",
    image: "/images/publications/exaflops.png",
    description:
      "A presentation for a scalable, end-to-end workflow for protein design. By augmenting protein sequences with natural language descriptions of their biochemical properties, the presenters train generative models that can be preferentially aligned with protein fitness landscapes.",
    authors:
      "Gautham Dharuman, Kyle Hippe, Alexander Brace, Sam Foreman, Vain Hatanp, Varuni K. Sastry, Huihuo Zheng, Logan Ward, Servesh Muralidharan, Archit Vasan, Bharat Kale, Carla M. Mann, Heng Ma, Yun-Hsuan Cheng, Yuliana Zamora, Shengchao Liu, Chaowei Xiao, Murali Emani, Tom Gibbs, Mahidhar Tatineni, Deepak Canchi, Jerome Mitchell, Koichi Yamada, Maria Garzaran, Michael E. Papka, Ian Foster, Rick Stevens, Anima Anandkumar, Venkatram Vishwanath, Arvind Ramanathan",
    doi: "10.1109/SC41406.2024.00013",
    year: 2024,
  },
];

/** Past this many, the section scrolls as a carousel instead of one row. */
export const publicationsPerRow = 4;

export function publicationsByYear(
  items: readonly Publication[],
): PublicationYear[] {
  const years = [...new Set(items.map((item) => item.year))].sort(
    (first, second) => second - first,
  );
  return years.map((year) => ({
    year,
    publications: items.filter((item) => item.year === year),
  }));
}

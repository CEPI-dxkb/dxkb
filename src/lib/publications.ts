/** One paper or presentation in the home page's "DXKB Publications" section. */
export interface Publication {
  title: string;
  /** The paper's own page (external; opens in a new tab). */
  url: string;
  /** A path under `public/`. */
  image: string;
  description: string;
}

/**
 * The home page's "DXKB Publications", newest first. Copied from the "What's
 * New" list on the legacy dxkb.org home page (`dxkb-web`'s
 * `public/js/p3/updates.js`), which is hand-edited too; until that site is
 * retired, a new paper goes in both lists. The source carries no dates, so the
 * cards show none.
 */
export const dxkbPublications: readonly Publication[] = [
  {
    title: "Breaking the ExaFLOPS Barrier",
    url: "https://ieeexplore.ieee.org/stamp/stamp.jsp?tp=&arnumber=10793126&tag=1",
    image: "/images/publications/exaflops.png",
    description:
      "A presentation for a scalable, end-to-end workflow for protein design. By augmenting protein sequences with natural language descriptions of their biochemical properties, the presenters train generative models that can be preferentially aligned with protein fitness landscapes.",
  },
  {
    title:
      "High-resolution in situ structures of hantavirus glycoprotein tetramers",
    url: "https://www.biorxiv.org/content/10.1101/2025.06.17.660152v1",
    image: "/images/publications/hantaviruses.jpg",
    description:
      "New World hantaviruses cause severe infections in humans, with case fatality rates approaching 40%. Previous structural studies have advanced our understanding of hantavirus glycoprotein architecture and function, however, the lack of high-resolution in situ structures of the glycoprotein tetramer and its lattice organization has limited mechanistic insights into viral assembly, entry, and antigenicity.",
  },
  {
    title:
      "Scalable Agentic Reasoning for Designing Biologics Targeting Intrinsically Disordered Proteins",
    url: "https://dl.acm.org/doi/10.1145/3815572.3815764",
    image: "/images/publications/idp-biologics.png",
    description:
      "Intrinsically disordered proteins (IDPs) represent crucial therapeutic targets due to their significant role in disease — approximately 80% of cancer-related proteins contain long disordered regions — but their lack of stable secondary/tertiary structures makes them “undruggable.”",
  },
];

/** Past this many, the section scrolls as a carousel instead of one row. */
export const publicationsPerRow = 4;

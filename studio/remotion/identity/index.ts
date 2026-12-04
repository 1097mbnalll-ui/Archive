// A visual identity is chosen per story. It fixes palette, type and the
// grammar of the camera so that every shot in one film speaks the same language.

export type Identity = {
  name: string;
  palette: {
    night: string; // deepest tone, used for dips and the map sea
    ink: string; // writing ink
    inkFresh: string; // ink while still wet
    annotation: string; // scholar's red-brown for glosses and marks
    paper: string;
    sand: string;
    ochre: string;
    clay: string;
    text: string; // light text over images
  };
  fonts: { display: string; text: string; manuscript: string };
  grain: number; // 0..1 film grain strength
  vignette: number; // 0..1, kept low
  /** Seconds a camera move should take at least; slow, deliberate. */
  minMoveSeconds: number;
};

export const nahd: Identity = {
  name: "صدر الإسلام — تهامة",
  palette: {
    night: "#14161c",
    ink: "#2a1d14",
    inkFresh: "#120b06",
    annotation: "#8a2f1d",
    paper: "#e6d6b4",
    sand: "#c9a877",
    ochre: "#a8743a",
    clay: "#7b4a2b",
    text: "#f1e7d2",
  },
  fonts: { display: "Amiri", text: "Noto Naskh Arabic", manuscript: "Amiri" },
  grain: 0.55,
  vignette: 0.35,
  minMoveSeconds: 4,
};

const identities: Record<string, Identity> = { nahd };

export const getIdentity = (name: string): Identity => identities[name] ?? nahd;

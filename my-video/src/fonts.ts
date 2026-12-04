import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const ARABIC_FONT = "Amiri";

loadFont({
  family: ARABIC_FONT,
  url: staticFile("fonts/amiri-arabic-400-normal.woff2"),
  weight: "400",
});
loadFont({
  family: ARABIC_FONT,
  url: staticFile("fonts/amiri-arabic-700-normal.woff2"),
  weight: "700",
});

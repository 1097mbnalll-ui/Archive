import { Composition, staticFile, type CalculateMetadataFunction } from "remotion";
import type { ResolvedProject } from "../shared/types";
import { Documentary, type DocumentaryProps } from "./Documentary";

// The film is described entirely by data: projects/<slug>/resolved.json is
// written by the pipeline from script, scenes and narration timings.
const calculateMetadata: CalculateMetadataFunction<DocumentaryProps> = async ({ props }) => {
  let resolved = props.resolved;
  if (!resolved) {
    const res = await fetch(staticFile(`${props.slug}/resolved.json`));
    resolved = (await res.json()) as ResolvedProject;
  }
  return {
    durationInFrames: resolved.durationInFrames,
    fps: resolved.meta.fps,
    width: resolved.meta.width,
    height: resolved.meta.height,
    props: { ...props, resolved },
  };
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Documentary"
    component={Documentary}
    durationInFrames={300}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ slug: "wafadat-bani-nahd", resolved: null, ambience: null }}
    calculateMetadata={calculateMetadata}
  />
);

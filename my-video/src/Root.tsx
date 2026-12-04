import { Composition } from "remotion";
import { NahdVideo } from "./NahdVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="NahdDelegation"
        component={NahdVideo}
        durationInFrames={750}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};

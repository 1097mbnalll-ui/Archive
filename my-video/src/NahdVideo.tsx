import { Track, useVideoConfig } from "remotion";
import { Background } from "./Background";
import { Scene } from "./Scene";
import "./fonts";

export const NahdVideo = () => {
  const { fps } = useVideoConfig();
  return (
    <>
      <Background />
      <Track name="المشاهد">
        <Scene
          name="العنوان"
          durationInFrames={5 * fps}
          heading="وفد قبيلة نهد"
          body="صفحة من عام الوفود"
          caption=""
        />
        <Scene
          name="القدوم"
          from={5 * fps}
          durationInFrames={5 * fps}
          heading=""
          body="من غَوْرَي تهامة، قدِم وفدُ بني نهد على رسول الله ﷺ في المدينة المنوّرة"
          caption=""
        />
        <Scene
          name="الخطيب"
          from={10 * fps}
          durationInFrames={5 * fps}
          heading=""
          body="وكان خطيبَهم طَهْفةُ بن أبي زهير النَّهدي، فتكلّم بين يديه ﷺ بفصاحةٍ وبيان"
          caption=""
        />
        <Scene
          name="الدعاء"
          from={15 * fps}
          durationInFrames={6 * fps}
          heading=""
          body="«اللهمّ بارِك لهم في مَحْضِها ومَخْضِها ومَذْقِها»"
          caption="من دعاء النبي ﷺ لبني نهد"
        />
        <Scene
          name="الختام"
          from={21 * fps}
          durationInFrames={4 * fps}
          heading="بنو نهد"
          body="وفدٌ خلّدته كتب السيرة"
          caption=""
        />
      </Track>
    </>
  );
};

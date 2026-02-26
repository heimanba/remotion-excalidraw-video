import "./index.css";
import { Composition } from "remotion";
import {
  ExcalidrawSequence,
  calculateSequenceMetadata,
} from "./ExcalidrawSequence";
import { STORYBOARD_SCENES } from "./config/storyboardScenes";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* Full storyboard sequence - all scenes combined */}
      <Composition
        id="Storyboard"
        component={ExcalidrawSequence}
        calculateMetadata={calculateSequenceMetadata}
        width={1920}
        height={1080}
        defaultProps={{
          scenes: STORYBOARD_SCENES,
          theme: "dark",
        }}
      />
    </>
  );
};

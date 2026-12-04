import { createContext, useContext } from "react";
import { staticFile } from "remotion";

// Project files live under projects/ (the Remotion public dir). In the CLI
// render they are reached with staticFile(); in the studio's Player they are
// served by the studio server under assetBase.
export const AssetBase = createContext<string>("");

export const useAsset = () => {
  const base = useContext(AssetBase);
  return (path: string) => {
    if (/^(https?:|data:|blob:)/.test(path)) return path;
    const clean = path.replace(/^\/+/, "");
    return base ? `${base.replace(/\/$/, "")}/${clean}` : staticFile(clean);
  };
};

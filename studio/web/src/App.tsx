import { useEffect, useState } from "react";
import { Projects } from "./Projects";
import { ProjectView } from "./ProjectView";

// Hash routes: #/ (projects) and #/p/<slug>/<tab>.
const parse = () => {
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, "")).split("/");
  return parts[0] === "p" && parts[1] ? { slug: parts[1], tab: parts[2] || "research" } : null;
};

export const App: React.FC = () => {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route ? <ProjectView key={route.slug} slug={route.slug} tab={route.tab} /> : <Projects />;
};

export const go = (slug: string | null, tab?: string) => {
  location.hash = slug ? `#/p/${encodeURIComponent(slug)}/${tab ?? "research"}` : "#/";
};

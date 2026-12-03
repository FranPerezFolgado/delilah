import { setTreeWidth, TREE_WIDTH } from "../editor/session";
import { t } from "../i18n";
import { Resizer } from "./ui/Resizer";

/**
 * The tree's left edge: drag it to widen or narrow the tree, double-click to go back
 * to the default width. The main column always keeps some room. `controls` is the
 * tree panel's id.
 */
export function TreeResizer({ width, controls, onChange }: { width: number; controls: string; onChange: (width: number) => void }) {
  return (
    <Resizer
      className="tresize"
      width={width}
      min={TREE_WIDTH.min}
      max={TREE_WIDTH.max}
      defaultWidth={TREE_WIDTH.default}
      grows="left"
      controls={controls}
      label={t("Cambiar el ancho del árbol")}
      title={t("Arrastra para cambiar el ancho; doble clic para restablecerlo")}
      scope=".tscreen"
      cssVar="--tree-w"
      room={(screen) => screen.clientWidth - TREE_WIDTH.mainMin}
      onChange={(w) => {
        onChange(w);
        setTreeWidth(w);
      }}
    />
  );
}

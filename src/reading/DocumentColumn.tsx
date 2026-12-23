import { useEffect, useState, type ComponentProps, type MouseEvent, type ReactNode, type RefObject } from "react";
import { EditorPane } from "@/editor/EditorPane";
import type { EditorLayout } from "@/editor/layout";
import type { Doc } from "@/files/useDocuments";
import type { Draft } from "@/files/useEditState";
import { basename, folderTrail } from "@/lib/paths";
import type { Prefs } from "@/settings/storage";
import { SourcePane } from "@/source/SourcePane";
import { hasFormulas, layOutFormulas } from "./formulaLayout";

type EditorProps = ComponentProps<typeof EditorPane>;

type Props = {
  doc: Doc;
  draft: Draft | undefined;
  dark: boolean;
  /** Which view shows: the source, the reading view until the editor has loaded, the editor. */
  source: boolean;
  editing: boolean;
  editorReady: boolean;
  /** The key of the editor pane; the Source view's adds ":source". */
  editorKey: string;
  shownHtml: string | undefined;
  prefs: Prefs;
  article: RefObject<HTMLElement | null>;
  /** Whether the document opens at its top, asked when its article is first shown. */
  opensAtTop: () => boolean;
  onDocClick: (e: MouseEvent) => void;
  onContextMenu: (e: MouseEvent) => void;
  sourcePane: () => ComponentProps<typeof SourcePane>;
  editorPane: () => Omit<EditorProps, "formatSlot" | "formatAlign" | "layout" | "tableSide" | "status" | "onOpenLink">;
  formatSlot: HTMLElement | null;
  layout: EditorLayout;
  saveStatus: ReactNode;
  onOpenLink: (href: string) => void;
};

/** The rendered document. */
function ReadingArticle(p: Pick<Props, "prefs" | "article" | "opensAtTop" | "onDocClick" | "onContextMenu"> & { html: string }) {
  // Set from the first render on: anything that measures the window before the first paint would lay out every formula.
  const [formulasLater] = useState(() => p.opensAtTop() && hasFormulas(p.html));
  useEffect(() => {
    if (formulasLater && p.article.current) void layOutFormulas(p.article.current);
  }, []);
  return (
    <article
      className="doc"
      data-click-large={p.prefs.openLarge !== "button" || undefined}
      data-formulas-later={formulasLater || undefined}
      ref={p.article}
      onClick={p.onDocClick}
      onContextMenu={p.onContextMenu}
      dangerouslySetInnerHTML={{ __html: p.html }}
    />
  );
}

/** The shown document under its folder trail: in the Source view, the reading view or the editor. */
export function DocumentColumn(p: Props) {
  const { doc, draft, dark, source, editing, editorReady, editorKey, shownHtml, prefs } = p;
  return (
    <div className="doc-column">
      <div className="breadcrumb" data-tip={doc.path}>
        {folderTrail(doc.path)} › {basename(doc.path)}
      </div>
      {source && <SourcePane key={`${editorKey}:source`} {...p.sourcePane()} />}
      {!editorReady && !source && shownHtml !== undefined && (
        <ReadingArticle key={`${doc.path}:${dark}:${draft ? "draft" : "file"}`} {...p} html={shownHtml} />
      )}
      {editing && (
        <EditorPane
          key={editorKey}
          {...p.editorPane()}
          formatSlot={p.formatSlot}
          formatAlign={prefs.formatBarAlign}
          layout={p.layout}
          tableSide={prefs.tableBar === "side"}
          status={p.saveStatus}
          onOpenLink={p.onOpenLink}
        />
      )}
    </div>
  );
}

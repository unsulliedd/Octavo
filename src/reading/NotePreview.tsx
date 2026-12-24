import type { MouseEvent, RefObject } from "react";
import { PREVIEW_ID, type ShownNote } from "./useNotePreview";

type Props = {
  note: ShownNote | undefined;
  box: RefObject<HTMLDivElement | null>;
  onClick: (e: MouseEvent, number: HTMLElement) => void;
  onContextMenu: (e: MouseEvent) => void;
};

/** A footnote's note beside its number. Its content is put in by `useNotePreview`. */
export function NotePreview({ note, box, onClick, onContextMenu }: Props) {
  if (!note) return null;
  return (
    <div
      id={PREVIEW_ID}
      className="doc note-preview"
      role="group"
      aria-label={`Footnote ${note.name}`}
      ref={box}
      onClick={(e) => onClick(e, note.number)}
      onContextMenu={onContextMenu}
    />
  );
}

import { useEffect, useRef, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import type { BoardEditor } from '../model/boardEditor';
import { worldToScreen, type Viewport } from '../model/geometry';
import { shiftCaret } from '../model/textDiff';
import type { BoardObject } from '../model/types';
import styles from './Canvas.module.css';
import { FONT_FAMILY, LINE_HEIGHT, TEXT_COLOR, textBoxFor } from './textLayout';

interface TextEditorProps {
  object: BoardObject;
  viewport: Viewport;
  editor: BoardEditor;
  onDone: () => void;
}

/**
 * An HTML textarea laid over the object while its text is edited. Each keystroke is written to the object's
 * Y.Text as a minimal diff; someone else's typing in the same text is merged in and the caret kept in place.
 * The textarea is uncontrolled on purpose: setting `value` from React would move the caret on every remote change.
 */
export function TextEditor({ object, viewport, editor, onDone }: TextEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const objectId = object.id;

  useEffect(() => {
    const textarea = ref.current;
    if (!textarea) return;
    const text = editor.textOf(objectId);
    textarea.value = text?.toString() ?? '';
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    if (!text) return;

    const onTextChange = (event: Y.YTextEvent) => {
      if (textarea.value === text.toString()) return; // our own keystroke, already on screen
      const start = shiftCaret(textarea.selectionStart, event.delta);
      const end = shiftCaret(textarea.selectionEnd, event.delta);
      textarea.value = text.toString();
      textarea.setSelectionRange(start, end);
    };
    text.observe(onTextChange);
    return () => text.unobserve(onTextChange);
  }, [editor, objectId]);

  const handleInput = () => {
    const textarea = ref.current!;
    editor.setText(objectId, textarea.value);
    // Text boxes grow with their content instead of cutting it off.
    if (object.type === 'text' && textarea.scrollHeight > textarea.clientHeight) {
      editor.update([[objectId, { h: object.h + (textarea.scrollHeight - textarea.clientHeight) / viewport.scale }]]);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      onDone();
    }
  };

  const box = textBoxFor(object);
  const { scale } = viewport;
  const topLeft = worldToScreen({ x: object.x + box.x, y: object.y + box.y }, viewport);
  return (
    <textarea
      ref={ref}
      className={styles.textEditor}
      aria-label="Edit text"
      style={{
        left: topLeft.x,
        top: topLeft.y,
        width: box.width * scale,
        height: box.height * scale,
        fontSize: object.fontSize * scale,
        fontFamily: FONT_FAMILY,
        fontWeight: box.bold ? 700 : 400,
        lineHeight: LINE_HEIGHT,
        textAlign: box.align,
        color: TEXT_COLOR,
      }}
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onBlur={onDone}
    />
  );
}

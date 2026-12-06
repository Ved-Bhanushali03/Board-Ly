import { useRef } from "react";
import "./StickyNotes.css";

const NOTE_COLORS = [
  { label: "Yellow", value: "#fff1a8" },
  { label: "Pink", value: "#ffc5d8" },
  { label: "Blue", value: "#b9ddff" },
  { label: "Green", value: "#c5f2ce" },
  { label: "Purple", value: "#dfccff" },
  { label: "Orange", value: "#ffd4ad" },
  { label: "White", value: "#ffffff" },
];

const NOTE_SHAPES = [
  { label: "Rectangle", value: "rectangle", icon: "rectangle" },
  { label: "Rounded rectangle", value: "rounded", icon: "rounded" },
  { label: "Circle", value: "circle", icon: "circle" },
  { label: "Oval", value: "oval", icon: "oval" },
  { label: "Square", value: "square", icon: "square" },
  { label: "Custom rounded card", value: "card", icon: "card" },
];

const IconButton = ({ label, icon, onClick, disabled = false, active = false }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className={`sticky-note-icon-button${active ? " is-active" : ""}`}
  >
    <span className="material-symbols-outlined" aria-hidden="true">{icon}</span>
  </button>
);

const colorWithOpacity = (color, opacity) => {
  const match = /^#([\da-f]{6})$/i.exec(color || "");
  if (!match) return `rgba(255, 241, 168, ${opacity / 100})`;
  const value = match[1];
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${opacity / 100})`;
};

const ShapeIcon = ({ shape }) => (
  <svg className={`sticky-note-shape-icon shape-icon-${shape}`} viewBox="0 0 24 24" aria-hidden="true">
    {shape === "circle" && <circle cx="12" cy="12" r="7" />}
    {shape === "oval" && <ellipse cx="12" cy="12" rx="8" ry="5.5" />}
    {shape === "rectangle" && <rect x="3" y="7" width="18" height="10" />}
    {shape === "rounded" && <rect x="4" y="6" width="16" height="12" rx="4" />}
    {shape === "square" && <rect x="5" y="5" width="14" height="14" />}
    {shape === "card" && <rect x="4" y="4" width="16" height="16" rx="5" />}
  </svg>
);

const StickyNote = ({ note, canEdit, selected, onSelect, onUpdate, onClose, onDelete, onCursorMove, onInteractionEnd }) => {
  const dragRef = useRef(null);
  const resizeRef = useRef(null);

  const beginDrag = (event) => {
    if (!canEdit || event.button !== 0 || event.target.closest("button, input, select")) return;
    onSelect();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: note.x,
      y: note.y,
    };
  };

  const moveDrag = (event) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    const drag = dragRef.current;
    onCursorMove(event.clientX, event.clientY);
    onUpdate({
      x: drag.x + (event.clientX - drag.pointerX) / note.zoom,
      y: drag.y + (event.clientY - drag.pointerY) / note.zoom,
    });
  };

  const endDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      onInteractionEnd(note.id);
    }
  };

  const beginResize = (event) => {
    if (!canEdit || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      pointerId: event.pointerId,
      handle: event.currentTarget.dataset.handle,
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: note.x,
      y: note.y,
      width: note.width,
      height: note.height,
    };
  };

  const moveResize = (event) => {
    if (resizeRef.current?.pointerId !== event.pointerId) return;
    const resize = resizeRef.current;
    onCursorMove(event.clientX, event.clientY);
    const deltaX = (event.clientX - resize.pointerX) / note.zoom;
    const deltaY = (event.clientY - resize.pointerY) / note.zoom;
    const handle = resize.handle;
    const fromLeft = handle.includes("w");
    const fromTop = handle.includes("n");
    const affectsWidth = fromLeft || handle.includes("e");
    const affectsHeight = fromTop || handle.includes("s");
    const minWidth = 180;
    const minHeight = 150;
    const maxWidth = Math.max(minWidth, Math.min(1000, window.innerWidth / note.zoom));
    const maxHeight = Math.max(minHeight, Math.min(1000, window.innerHeight / note.zoom));

    let width = resize.width;
    let height = resize.height;
    if (affectsWidth) {
      width = Math.max(minWidth, Math.min(maxWidth, resize.width + (fromLeft ? -deltaX : deltaX)));
    }
    if (affectsHeight) {
      height = Math.max(minHeight, Math.min(maxHeight, resize.height + (fromTop ? -deltaY : deltaY)));
    }

    const preserveRatio = note.shape === "circle" || note.shape === "square" || note.shape === "oval";
    if (preserveRatio) {
      const ratio = resize.width / resize.height;
      if (affectsWidth && affectsHeight) {
        const widthChange = Math.abs(width - resize.width) / resize.width;
        const heightChange = Math.abs(height - resize.height) / resize.height;
        if (widthChange >= heightChange) height = width / ratio;
        else width = height * ratio;
      } else if (affectsWidth) {
        height = width / ratio;
      } else if (affectsHeight) {
        width = height * ratio;
      }
      const scale = Math.min(1, maxWidth / width, maxHeight / height);
      width *= scale;
      height *= scale;
      const minScale = Math.max(minWidth / width, minHeight / height, 1);
      width *= minScale;
      height *= minScale;
    }

    width = Math.max(minWidth, Math.min(maxWidth, width));
    height = Math.max(minHeight, Math.min(maxHeight, height));
    let x = fromLeft ? resize.x + resize.width - width : resize.x;
    let y = fromTop ? resize.y + resize.height - height : resize.y;
    if (preserveRatio && affectsWidth !== affectsHeight) {
      if (affectsWidth) y = resize.y + (resize.height - height) / 2;
      else x = resize.x + (resize.width - width) / 2;
    }
    onUpdate({ x, y, width, height });
  };

  const endResize = (event) => {
    if (resizeRef.current?.pointerId === event.pointerId) {
      resizeRef.current = null;
      onInteractionEnd(note.id);
    }
  };

  if (note.closed) return null;

  const noteStyle = {
    left: note.x,
    top: note.y,
    width: note.width,
    height: note.minimized ? 44 : note.height,
    zIndex: note.zIndex,
    "--note-background": colorWithOpacity(note.backgroundColor, note.opacity),
    "--note-text-color": note.textColor,
    "--note-radius": {
      rectangle: "4px",
      rounded: "18px",
      circle: "50%",
      oval: "50%",
      square: "8px",
      card: "28px",
    }[note.shape] || "18px",
  };

  return (
    <article
      className={`sticky-note-card sticky-note-shape-${note.shape}${note.minimized ? " is-minimized" : ""}${selected ? " is-selected" : ""}`}
      style={noteStyle}
      aria-label="Sticky note"
      onPointerDown={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <header
        className="sticky-note-header"
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <input
          type="text"
          className="sticky-note-title-input"
          value={note.title || ""}
          onChange={(event) => onUpdate({ title: event.target.value })}
          placeholder="Add heading..."
          aria-label="Sticky note heading"
          readOnly={!canEdit}
          maxLength={200}
          onPointerDown={(event) => event.stopPropagation()}
          onFocus={onSelect}
        />
        <div className="sticky-note-header-actions">
          {canEdit && (
            <>
              <IconButton label={note.minimized ? "Restore note" : "Minimize note"} icon={note.minimized ? "open_in_full" : "minimize"} onClick={() => onUpdate({ minimized: !note.minimized })} />
              <IconButton label="Hide to dock" icon="vertical_align_bottom" onClick={onClose} />
              <IconButton label="Delete note" icon="delete" onClick={onDelete} />
            </>
          )}
        </div>
      </header>

      {!note.minimized && (
        <>
          <textarea
            className={`sticky-note-text${note.shape === "circle" || note.shape === "oval" ? " is-centered" : ""}`}
            value={note.text}
            onChange={(event) => onUpdate({ text: event.target.value })}
            placeholder="Write your note here..."
            aria-label="Sticky note text"
            readOnly={!canEdit}
            maxLength={10000}
            style={{
              fontSize: `${note.fontSize}px`,
              fontWeight: note.bold ? 700 : 400,
              fontStyle: note.italic ? "italic" : "normal",
              textDecoration: note.underline ? "underline" : "none",
              textAlign: note.align,
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onFocus={onSelect}
          />

          {canEdit && selected && (
            <div className="sticky-note-resize-handles" aria-label="Resize sticky note">
              {[
                ["nw", "top-left"],
                ["n", "top"],
                ["ne", "top-right"],
                ["e", "right"],
                ["se", "bottom-right"],
                ["s", "bottom"],
                ["sw", "bottom-left"],
                ["w", "left"],
              ].map(([handle, label]) => (
                <button
                  key={handle}
                  type="button"
                  data-handle={handle}
                  className={`sticky-note-resize-handle handle-${handle}`}
                  aria-label={`Resize note from ${label}`}
                  title={`Resize from ${label}`}
                  onPointerDown={beginResize}
                  onPointerMove={moveResize}
                  onPointerUp={endResize}
                  onPointerCancel={endResize}
                />
              ))}
            </div>
          )}
        </>
      )}
    </article>
  );
};

const StickyNoteSettings = ({ note, onUpdate, onDuplicate, onDelete, onDeselect }) => {
  if (!note) return null;

  const updateShape = (shape) => {
    onUpdate({
      shape,
      ...(shape === "circle" || shape === "square"
        ? { width: 250, height: 250 }
        : shape === "oval"
        ? { width: 340, height: 220 }
        : {}),
    });
  };

  return (
    <section className="sticky-note-settings" aria-label="Selected sticky note settings">
      <header className="sticky-note-settings-header">
        <div>
          <p className="sticky-note-settings-title">Note properties</p>
          <p className="sticky-note-settings-subtitle">Changes apply to this note</p>
        </div>
        <IconButton label="Close note properties" icon="close" onClick={onDeselect} />
      </header>

      <div className="sticky-note-setting-group">
        <span className="sticky-note-setting-label">Background</span>
        <div className="sticky-note-swatches">
          {NOTE_COLORS.map((color) => (
            <button
              key={color.value}
              type="button"
              aria-label={`${color.label} background`}
              title={color.label}
              className={`sticky-note-swatch${note.backgroundColor === color.value ? " is-selected" : ""}`}
              style={{ backgroundColor: color.value }}
              onClick={() => onUpdate({ backgroundColor: color.value })}
            />
          ))}
          <label className="sticky-note-color-picker" title="Choose custom background color">
            <span className="material-symbols-outlined" aria-hidden="true">colorize</span>
            <input
              type="color"
              aria-label="Custom background color"
              value={note.backgroundColor}
              onChange={(event) => onUpdate({ backgroundColor: event.target.value })}
            />
          </label>
        </div>
      </div>

      <label className="sticky-note-setting-group">
        <span className="sticky-note-setting-label">Opacity <strong>{note.opacity}%</strong></span>
        <input
          type="range"
          min="0"
          max="100"
          value={note.opacity}
          aria-label="Background opacity"
          onChange={(event) => onUpdate({ opacity: Number(event.target.value) })}
        />
      </label>

      <div className="sticky-note-setting-group">
        <span className="sticky-note-setting-label">Shape</span>
        <div className="sticky-note-shape-grid" role="group" aria-label="Note shape">
          {NOTE_SHAPES.map((shape) => (
            <button
              key={shape.value}
              type="button"
              aria-label={shape.label}
              aria-pressed={note.shape === shape.value}
              title={shape.label}
              className={`sticky-note-shape-button${note.shape === shape.value ? " is-selected" : ""}`}
              onClick={() => updateShape(shape.value)}
            >
              <ShapeIcon shape={shape.icon} />
            </button>
          ))}
        </div>
      </div>

      <div className="sticky-note-setting-group">
        <span className="sticky-note-setting-label">Text formatting</span>
        <div className="sticky-note-format-row">
          <label className="sticky-note-font-size-control">
            <input
              type="range"
              min="8"
              max="72"
              step="1"
              value={note.fontSize}
              aria-label="Font size"
              title="Font size"
              onChange={(event) => onUpdate({ fontSize: Number(event.target.value) })}
            />
            <span aria-live="polite">{note.fontSize}px</span>
          </label>
          <IconButton label="Bold" icon="format_bold" onClick={() => onUpdate({ bold: !note.bold })} active={note.bold} />
          <IconButton label="Italic" icon="format_italic" onClick={() => onUpdate({ italic: !note.italic })} active={note.italic} />
          <IconButton label="Underline" icon="format_underlined" onClick={() => onUpdate({ underline: !note.underline })} active={note.underline} />
        </div>
        <div className="sticky-note-format-row">
          <IconButton label="Align left" icon="format_align_left" onClick={() => onUpdate({ align: "left" })} active={note.align === "left"} />
          <IconButton label="Align center" icon="format_align_center" onClick={() => onUpdate({ align: "center" })} active={note.align === "center"} />
          <IconButton label="Align right" icon="format_align_right" onClick={() => onUpdate({ align: "right" })} active={note.align === "right"} />
          <label className="sticky-note-text-color" title="Text color">
            <span className="material-symbols-outlined" aria-hidden="true">format_color_text</span>
            <input
              type="color"
              aria-label="Text color"
              value={note.textColor}
              onChange={(event) => onUpdate({ textColor: event.target.value })}
            />
          </label>
        </div>
      </div>

      <div className="sticky-note-setting-actions">
        <IconButton label="Duplicate note" icon="content_copy" onClick={onDuplicate} />
        <IconButton label="Delete note" icon="delete" onClick={onDelete} />
        <button
          type="button"
          onClick={() => onUpdate({ backgroundColor: "#fff1a8", opacity: 100, shape: "rounded", textColor: "#27231b" })}
        >
          Reset style
        </button>
      </div>
    </section>
  );
};

const StickyNotes = ({ notes, canEdit, pan, zoom, selectedNoteId, onSelect, onDeselect, onUpdate, onDuplicate, onClose, onDelete, onRestore, onCursorMove, onInteractionEnd }) => {
  const closedNotes = notes.filter((note) => note.closed);
  const visibleNotes = notes.filter((note) => !note.closed);
  const selectedNote = visibleNotes.find((note) => note.id === selectedNoteId);

  return (
    <>
      <div
        className="sticky-notes-world"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        aria-label="Sticky notes workspace"
      >
        {visibleNotes.map((note) => (
          <StickyNote
            key={note.id}
            note={{ ...note, zoom }}
            canEdit={canEdit}
            selected={note.id === selectedNoteId}
            onSelect={() => onSelect(note.id)}
            onCursorMove={onCursorMove}
            onInteractionEnd={onInteractionEnd}
            onUpdate={(changes) => onUpdate(note.id, changes)}
            onClose={() => onClose(note.id)}
            onDelete={() => onDelete(note.id)}
          />
        ))}
      </div>
      {canEdit && (
        <StickyNoteSettings
          note={selectedNote}
          onUpdate={(changes) => onUpdate(selectedNote.id, changes)}
          onDuplicate={() => onDuplicate(selectedNote)}
          onDelete={() => onDelete(selectedNote.id)}
          onDeselect={onDeselect}
        />
      )}
      {closedNotes.length > 0 && (
        <aside className="sticky-notes-dock" aria-label="Closed sticky notes">
          <span className="material-symbols-outlined" aria-hidden="true">sticky_note_2</span>
          {closedNotes.map((note) => {
            const noteLabel = note.title?.trim() || note.text.trim().split("\n")[0] || "Empty note";
            return (
              <div key={note.id} className="sticky-notes-dock-item">
                <button
                  type="button"
                  className="sticky-notes-dock-restore"
                  title={`Restore note: ${noteLabel.slice(0, 60)}`}
                  aria-label={`Restore note ${noteLabel.slice(0, 30)}`}
                  onClick={() => onRestore(note.id)}
                >
                  {noteLabel.slice(0, 14)}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className="sticky-notes-dock-delete"
                    title="Delete note permanently"
                    aria-label={`Delete note ${noteLabel.slice(0, 30)}`}
                    onClick={() => onDelete(note.id)}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">close</span>
                  </button>
                )}
              </div>
            );
          })}
        </aside>
      )}
    </>
  );
};

export default StickyNotes;

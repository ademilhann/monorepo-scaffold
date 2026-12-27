import { type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import { api } from "@/api";
import { useDraft } from "@/draft";
import { CHOOSABLE, isPhoto, MOST_FILES, taken } from "@/files";
import type { Said } from "@/model";
import { shrink } from "@/photo";
import { ClipIcon, CloseIcon, FileIcon, SendIcon } from "@/parts/Icons";
import { Problem } from "@/parts/Problem";

interface Props {
  label: string;
  placeholder: string;
  button: string;
  busy: boolean;
  rows: number;
  draft: string;
  compact?: boolean;
  focused?: boolean;
  below?: (text: string) => ReactNode;
  onSend: (said: Said) => Promise<boolean>;
}

interface Added {
  key: string;
  name: string;
  preview: string | null;
  id: string | null;
}

export function Writer({ label, placeholder, button, busy, rows, draft, compact, focused, below, onSend }: Props) {
  const [text, setText] = useDraft(draft);
  const [files, setFiles] = useState<Added[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  const isUploading = files.some(({ id }) => id === null);
  const isReady = !busy && !isUploading && text.trim() !== "";

  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const remove = (key: string) => setFiles((all) => all.filter((added) => added.key !== key));
  const previewOf = (file: File) => {
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    return url;
  };
  const add = async (file: File) => {
    const key = crypto.randomUUID();
    const photo = isPhoto(file);
    setFiles((all) => [...all, { key, name: file.name, preview: photo ? previewOf(file) : null, id: null }]);
    try {
      const { id } = await api.addFile(photo ? await shrink(file) : file, file.name);
      setFiles((all) => all.map((added) => (added.key === key ? { ...added, id } : added)));
    } catch (error) {
      remove(key);
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const addAll = (chosen: Iterable<File>) => {
    const { files: accepted, problem: refused } = taken([...chosen], MOST_FILES - files.length);
    setProblem(refused);
    accepted.forEach((file) => void add(file));
  };
  const addFrom = (event: ClipboardEvent | DragEvent, source: DataTransfer) => {
    if (source.files.length > 0) {
      event.preventDefault();
      addAll(source.files);
    }
  };
  const allowDrop = (event: DragEvent) => {
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
    }
  };
  const send = async (event?: SubmitEvent) => {
    event?.preventDefault();
    if (!isReady) {
      return;
    }
    const sent = files.flatMap(({ id, name, preview }) => (id ? [{ id, name, preview }] : []));
    const pictures = sent.filter(({ preview }) => preview !== null).map(({ id }) => id);
    const documents = sent.filter(({ preview }) => preview === null).map(({ id, name }) => ({ id, name }));
    if (await onSend({ text, pictures, documents })) {
      setText("");
      setFiles([]);
    }
  };
  const sendWithKeys = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      void send();
    }
  };
  return (
    <>
      <form className={compact ? "writer compact" : "writer"} onSubmit={(event) => void send(event)} onDragOver={allowDrop} onDrop={(event) => addFrom(event, event.dataTransfer)}>
        {files.length > 0 && (
          <ul className="added" aria-label="Added files">
            {files.map(({ key, name, preview, id }) => (
              <li key={key} className={id ? undefined : "waiting"}>
                {preview ? (
                  <img src={preview} alt="" />
                ) : (
                  <span className="file" title={name}>
                    <FileIcon />
                    <span>{name}</span>
                  </span>
                )}
                <button type="button" aria-label={preview ? "Remove the photo" : `Remove: ${name}`} onClick={() => remove(key)}>
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          aria-label={label}
          placeholder={placeholder}
          rows={rows}
          value={text}
          autoFocus={focused}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={sendWithKeys}
          onPaste={(event) => addFrom(event, event.clipboardData)}
        />
        <input
          ref={chooser}
          type="file"
          accept={CHOOSABLE}
          multiple
          hidden
          aria-label="Choose files"
          onChange={(event) => {
            addAll(event.target.files ?? []);
            event.target.value = "";
          }}
        />
        <button type="button" className="quiet attach" aria-label="Add files" title="Photo, PDF, HTML or MD" disabled={files.length >= MOST_FILES} onClick={() => chooser.current?.click()}>
          <ClipIcon />
          {!compact && <span>Add files</span>}
        </button>
        <button type="submit" className="primary" aria-label={button} disabled={!isReady}>
          {compact ? <SendIcon /> : button}
        </button>
      </form>
      <Problem text={problem} />
      {below?.(text)}
    </>
  );
}

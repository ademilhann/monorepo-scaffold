import type { ReactNode } from "react";
import { fileUrl, screenshotUrl } from "@/api";
import type { Message, Shot } from "@/model";
import { type Mark, stampOf } from "@/view";
import { FileIcon } from "@/parts/Icons";
import { Lines } from "@/parts/Lines";
import { Prose } from "@/parts/Prose";
import { Sheet } from "@/parts/Sheet";
import { Shots } from "@/parts/Shots";
import type { Sheet as Picture } from "@/parts/Viewer";

interface Props {
  message: Message;
  requestId: number;
  folded: boolean;
  busy?: boolean;
  onMark?: (picture: Picture, mark: Mark, text: string) => Promise<boolean>;
  children?: ReactNode;
}

const pictureOf = (requestId: number, { file_id, caption, before_file_id }: Shot): Picture => ({
  url: screenshotUrl(requestId, file_id),
  caption,
  before: before_file_id && screenshotUrl(requestId, before_file_id),
});

export function Said({ message, requestId, folded, busy, onMark, children }: Props) {
  const time = <time dateTime={message.createdAt}>{stampOf(message.createdAt, new Date())}</time>;
  switch (message.kind) {
    case "summary":
      return (
        <Sheet label="Summary" time={time} title={message.payload.title} folded={folded} actions={children}>
          <p className="goal">{message.payload.goal}</p>
          <Lines title="What will change" lines={message.payload.changes} />
          <Lines title="What we lose" warning lines={message.payload.losses} />
          <Lines title="Not part of this" lines={message.payload.out_of_scope} />
          <Lines title="What you will see when it is done" lines={message.payload.acceptance} />
        </Sheet>
      );
    case "result":
      return (
        <Sheet label="Result" time={time} title={message.text} folded={folded} actions={children}>
          {message.payload.screenshots && (
            <Shots pictures={message.payload.screenshots.map((shot) => pictureOf(requestId, shot))} busy={busy} onMark={folded ? undefined : onMark} />
          )}
          <Lines title="What changed" lines={message.payload.summary} />
          <Lines title="How to try it" lines={message.payload.how_to_check} />
          <Lines title="What you should know" lines={message.payload.risks} />
          <Lines title="To do before the release" lines={message.payload.manual_steps} />
        </Sheet>
      );
    default:
      return (
        <div className={`turn said ${message.author} ${message.kind}`}>
          {message.author === "agent" ? <Prose text={message.text} /> : <p>{message.text}</p>}
          {message.kind === "text" && message.payload?.pictures && (
            <Shots small pictures={message.payload.pictures.map((id) => ({ url: fileUrl(requestId, id), caption: "Added photo" }))} />
          )}
          {message.kind === "text" && message.payload?.documents && (
            <ul className="files" aria-label="Added files">
              {message.payload.documents.map(({ id, name }) => (
                <li key={id}>
                  <a className="file" href={fileUrl(requestId, id)} target="_blank" rel="noreferrer" title={name}>
                    <FileIcon />
                    <span>{name}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {time}
          {children}
        </div>
      );
  }
}

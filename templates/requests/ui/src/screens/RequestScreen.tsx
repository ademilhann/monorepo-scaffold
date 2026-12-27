import { Fragment, useCallback, useRef, useState } from "react";
import { type Action, api } from "../api";
import { hasDraft } from "../draft";
import { goTo, useNewest, usePolled, useTask } from "../hooks";
import type { Message, Said as Words, User } from "../model";
import { Activity } from "../parts/Activity";
import { Answers } from "../parts/Answers";
import { Approved } from "../parts/Approved";
import { BuildHistory } from "../parts/BuildHistory";
import { CloseRequest } from "../parts/CloseRequest";
import { Decision } from "../parts/Decision";
import { Delivery } from "../parts/Delivery";
import { BackIcon, DownIcon } from "../parts/Icons";
import { Link } from "../parts/Link";
import { Loading } from "../parts/Loading";
import { NoticeOffer } from "../parts/NoticeOffer";
import { Path } from "../parts/Path";
import { Problem } from "../parts/Problem";
import { Said } from "../parts/Said";
import { ToTop } from "../parts/ToTop";
import type { Sheet } from "../parts/Viewer";
import { Writer } from "../parts/Writer";
import { withMark } from "../photo";
import {
  buildNoteOf,
  canContinue,
  conversationOf,
  dollars,
  isResult,
  KEEP_TALKING,
  type Mark,
  markText,
  stationsOf,
  statusText,
  toneOf,
} from "../view";

const APPROVAL = {
  summary: { action: "approve", text: "Approve the summary" },
  result: { action: "accept", text: "Approve the result" },
} as const;

export function RequestScreen({ id, user, explain }: { id: number; user: User; explain: (error: unknown) => string }) {
  const read = useCallback(() => api.request(id), [id]);
  const { value: page, problem, replace } = usePolled(read, explain);
  const task = useTask(explain);
  const talk = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const [approvals, setApprovals] = useState(0);
  const { unseen, goToNewest, followNext } = useNewest(talk, end, page?.messages.length ?? 0);

  if (!page) {
    return <div className="column">{problem ? <Problem text={problem} /> : <Loading />}</div>;
  }

  const conversation = conversationOf(page);
  const stations = stationsOf(page.status, page.endedIn);
  const lastResult = page.messages.findLast(isResult);
  const draft = `${user.login}/${id}`;
  const say = (said: Words) =>
    task.run(async () => {
      followNext();
      replace(await api.say(id, said));
    });
  const answer = (text: string) => void say({ text, pictures: [], documents: [] });
  const continueIt = (said: Words) =>
    task.run(async () => {
      const opened = await api.open({ ...said, followsId: id, folderId: page.folderId });
      goTo(`/requests/${opened.id}`);
    });
  const archive = (archived: boolean) => () =>
    void task.run(async () => {
      await api.put(id, { folderId: page.folderId, archived });
      replace({ ...page, archived });
    });
  const act = (action: Action) => () => void task.run(async () => replace(await api.act(id, action)));
  const approve = (action: Action) => () =>
    void task.run(async () => {
      followNext();
      replace(await api.act(id, action));
      setApprovals((count) => count + 1);
    });
  const sendMark = (picture: Sheet, mark: Mark, text: string) =>
    task.run(async () => {
      const marked = await api.addFile(await withMark(picture.url, mark));
      followNext();
      replace(await api.say(id, { text: markText(picture.caption, mark, text), pictures: [marked.id], documents: [] }));
    });

  const reply = (message: Message) => {
    switch (message.kind) {
      case "question":
        return <Answers question={message.payload} busy={task.busy} onAnswer={answer} />;
      case "closing":
        return (
          <div className="choices">
            <button type="button" className="primary" disabled={task.busy} onClick={act("cancel")}>
              Fine, close the request
            </button>
            <button type="button" disabled={task.busy} onClick={() => answer(KEEP_TALKING)}>
              {KEEP_TALKING}
            </button>
          </div>
        );
      default:
        return null;
    }
  };

  const writer = (focused: boolean) => (
    <Writer
      label="Your message"
      placeholder={conversation.placeholder}
      button="Send"
      rows={1}
      compact
      draft={draft}
      focused={focused}
      busy={task.busy}
      onSend={say}
    />
  );
  const approval = page.status === "summary" || page.status === "result" ? APPROVAL[page.status] : null;
  const history = page.status !== "building" && Boolean(page.buildSeconds) && (
    <BuildHistory id={id} seconds={page.buildSeconds ?? 0} halted={page.endedIn === "building"} explain={explain} />
  );

  return (
    <div className="request">
      <div className="heading" ref={heading}>
        <div className="tools">
          <Link to="/" className="back">
            <BackIcon />
            All requests
          </Link>
          {conversation.canClose && <CloseRequest busy={task.busy} onClose={act("cancel")} />}
          {(page.archived || !conversation.canClose) && (
            <button type="button" className="quiet" disabled={task.busy} onClick={archive(!page.archived)}>
              {page.archived ? "Take out of the archive" : "Archive it"}
            </button>
          )}
        </div>
        <h1>{page.title}</h1>
        {page.followsId && (
          <p className="follows">
            Continues <Link to={`/requests/${page.followsId}`}>an earlier request</Link>
          </p>
        )}
      </div>
      <aside className={`rail ${toneOf(page)}`}>
        <p className="where">{statusText(page)}</p>
        {stations && <Path stations={stations} />}
        {user.admin && (
          <p className="details">
            <span>{page.owner}</span>
            <span>{dollars(page.costCents ?? 0)}</span>
            {page.prUrl && (
              <a href={page.prUrl} target="_blank" rel="noreferrer">
                PR
              </a>
            )}
          </p>
        )}
      </aside>
      <div className="talk" aria-live="polite" ref={talk}>
        {conversation.messages.map((message) => (
          <Fragment key={message.id}>
            {message === lastResult && history}
            <Said
              message={message}
              requestId={id}
              folded={conversation.foldedIds.has(message.id)}
              busy={task.busy}
              onMark={message === conversation.openMessage ? sendMark : undefined}
            >
              {message === conversation.openMessage && reply(message)}
            </Said>
          </Fragment>
        ))}
        {!lastResult && history}
        {page.status === "live" && (
          <Delivery
            page={page}
            outcome={lastResult?.payload ?? null}
            busy={task.busy}
            onJudge={(verdict) => void task.run(async () => replace(await api.judge(id, verdict)))}
          />
        )}
        {page.steps ? (
          <Activity steps={page.steps} note={conversation.workingText} />
        ) : (
          conversation.workingText && <p className="working">{conversation.workingText}</p>
        )}
        {page.status === "building" && buildNoteOf(page, new Date()) && <small>{buildNoteOf(page, new Date())}</small>}
        {page.status === "building" && <NoticeOffer login={user.login} explain={explain} />}
        {page.publishProblem && (
          <Problem text={`The pull request could not be opened yet and is being tried again. Reason: ${page.publishProblem}`} />
        )}
        {page.canRetry && (
          <div className="choices">
            <button type="button" className="primary" disabled={task.busy} onClick={act("retry")}>
              Try again
            </button>
          </div>
        )}
        <Problem text={task.problem ?? problem} />
        <ToTop heading={heading} />
        <div ref={end} className="end" />
      </div>
      <Approved key={approvals} shown={approvals > 0} />
      {(conversation.canWrite || canContinue(page) || unseen) && (
        <div className="dock">
          {unseen && (
            <button type="button" className="newest" onClick={goToNewest}>
              <DownIcon />
              New message
            </button>
          )}
          {approval ? (
            <Decision
              key={page.status}
              approve={approval.text}
              busy={task.busy}
              note={page.status === "summary" ? (buildNoteOf(page, new Date()) ?? "The build starts when you approve.") : null}
              startsOpen={hasDraft(draft)}
              onApprove={approve(approval.action)}
            >
              {writer(!hasDraft(draft))}
            </Decision>
          ) : (
            conversation.canWrite && writer(false)
          )}
          {canContinue(page) && (
            <Writer
              label="Your next request"
              placeholder="Ask for one more thing"
              button="Start as a new request"
              rows={1}
              compact
              draft={`${draft}/next`}
              busy={task.busy}
              onSend={continueIt}
            />
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { api } from "../api";
import { goTo, usePolled, useTask } from "../hooks";
import type { Card, News, Place, Said, User } from "../model";
import { FolderTools } from "../parts/FolderTools";
import { Loading } from "../parts/Loading";
import { MovableRow } from "../parts/MovableRow";
import { Problem } from "../parts/Problem";
import { SearchBar } from "../parts/SearchBar";
import { Shelves } from "../parts/Shelves";
import { SimilarRequests } from "../parts/SimilarRequests";
import { Writer } from "../parts/Writer";
import { emptyText, groupsOf, isSearching, NO_SEARCH, searched, type Shelf, waitingFirst } from "../view";

const ENOUGH_TO_SEARCH = 5;
const SHOWN_WAITING = 3;

const readDesk = async () => {
  const [cards, folders] = await Promise.all([api.requests(), api.folders()]);
  return { cards, folders };
};

export function RequestsScreen({ user, shelf, explain }: { user: User; shelf: Shelf; explain: (error: unknown) => string }) {
  const { value: desk, problem, replace } = usePolled(readDesk, explain);
  const [dragged, setDragged] = useState<Card | null>(null);
  const [search, setSearch] = useState(NO_SEARCH);
  const [news, setNews] = useState<News[]>([]);
  const [allWaiting, setAllWaiting] = useState(false);
  const opening = useTask(explain);
  const sorting = useTask(explain);

  useEffect(() => {
    api
      .news()
      .then(setNews)
      .catch(() => undefined);
  }, []);

  const open = (said: Said) =>
    opening.run(async () => {
      const { id } = await api.open({ ...said, folderId: shelf.kind === "folder" ? shelf.id : undefined });
      goTo(`/requests/${id}`);
    });
  const change = (step: () => Promise<unknown>) =>
    sorting.run(async () => {
      await step();
      replace(await readDesk());
    });
  const move = (card: Card, place: Place) => {
    setDragged(null);
    void change(() => api.put(card.id, place));
  };

  const cards = desk?.cards ?? [];
  const folder = shelf.kind === "folder" ? desk?.folders.find((one) => one.id === shelf.id) : undefined;
  const { waiting, rest } = waitingFirst(shelf, cards);
  const shownWaiting = allWaiting ? waiting : waiting.slice(0, SHOWN_WAITING);
  const isFirst = desk?.cards.length === 0 && desk.folders.length === 0;
  const found = searched(cards, search);

  const group = (title: string, members: Card[]) => (
    <section key={title} className="group">
      <h2>{title}</h2>
      <ul>
        {members.map((card) => (
          <MovableRow
            key={card.id}
            card={card}
            folders={desk?.folders ?? []}
            showOwner={user.admin}
            busy={sorting.busy}
            onMove={move}
            onDrag={setDragged}
          />
        ))}
      </ul>
    </section>
  );

  return (
    <div className={isFirst ? "home first" : "home"}>
      {waiting.length > 0 && (
        <div className="requests awaiting">
          {group("Waiting for you", shownWaiting)}
          {waiting.length > shownWaiting.length && (
            <button type="button" className="quiet" onClick={() => setAllWaiting(true)}>
              Show all {waiting.length} waiting requests
            </button>
          )}
        </div>
      )}
      <section className="opening">
        <h1>What should change in MS?</h1>
        <p>{folder ? `Your new request goes into the folder “${folder.name}”.` : "Write what you have in mind, in your own words. We ask about the rest."}</p>
        <Writer
          label="Your request"
          placeholder="For example: hide cancelled orders from the order list."
          button="Start the request"
          rows={4}
          draft={`${user.login}/new`}
          busy={opening.busy}
          below={(text) => <SimilarRequests text={text} cards={cards} news={news} />}
          onSend={open}
        />
        <Problem text={opening.problem ?? problem} />
      </section>
      {!isFirst && (
        <div className="requests">
          {!desk && !problem && <Loading />}
          {cards.length > ENOUGH_TO_SEARCH && <SearchBar search={search} cards={cards} onChange={setSearch} />}
          {desk && !isSearching(search) && (
            <Shelves
              shelf={shelf}
              folders={desk.folders}
              cards={cards}
              dragged={dragged}
              busy={sorting.busy}
              onDrop={move}
              onAdd={(name) => change(() => api.addFolder(name))}
            />
          )}
          {folder && !isSearching(search) && (
            <FolderTools
              key={folder.id}
              folder={folder}
              busy={sorting.busy}
              onRename={(name) => change(() => api.renameFolder(folder.id, name))}
              onRemove={() => void change(() => api.removeFolder(folder.id)).then((done) => done && goTo("/"))}
            />
          )}
          <Problem text={sorting.problem} />
          {isSearching(search) ? (
            <>
              {found.length > 0 ? group(`${found.length} found`, found) : <p className="empty">No request matches your search.</p>}
              <button type="button" className="quiet clear" onClick={() => setSearch(NO_SEARCH)}>
                Clear the search
              </button>
            </>
          ) : (
            <>
              {desk && rest.length === 0 && waiting.length === 0 && <p className="empty">{emptyText(shelf)}</p>}
              {groupsOf(rest).map(({ title, cards: members }) => group(title, members))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

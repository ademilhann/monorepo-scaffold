import type { Card } from "@/model";
import { ownersOf, type Search } from "@/view";
import { SearchIcon } from "@/parts/Icons";

interface Props {
  search: Search;
  cards: Card[];
  onChange: (search: Search) => void;
}

export function SearchBar({ search, cards, onChange }: Props) {
  const owners = ownersOf(cards);
  return (
    <div className="search" role="search">
      <label className="words">
        <SearchIcon />
        <input
          type="search"
          aria-label="Search the requests"
          placeholder="Search the requests"
          value={search.text}
          onChange={(event) => onChange({ ...search, text: event.target.value })}
        />
      </label>
      <select aria-label="Status" value={search.part} onChange={(event) => onChange({ ...search, part: event.target.value as Search["part"] })}>
        <option value="">Any status</option>
        <option value="yours">Waiting for you</option>
        <option value="running">In progress</option>
        <option value="ended">Done</option>
      </select>
      {owners.length > 1 && (
        <select aria-label="Person" value={search.owner} onChange={(event) => onChange({ ...search, owner: event.target.value })}>
          <option value="">Everyone</option>
          {owners.map((owner) => (
            <option key={owner}>{owner}</option>
          ))}
        </select>
      )}
    </div>
  );
}

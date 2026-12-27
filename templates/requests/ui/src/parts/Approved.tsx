import { CheckIcon } from "@/parts/Icons";

export function Approved({ shown }: { shown: boolean }) {
  return shown ? (
    <p className="approved" role="status">
      <CheckIcon />
      Approved
    </p>
  ) : null;
}

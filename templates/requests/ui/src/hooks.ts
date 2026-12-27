import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, CallError } from "./api";
import { titleWith, waitsForMe } from "./view";

const POLL_EVERY = 2000;
const MOVED = "ms-requests-moved";

function subscribe(changed: () => void) {
  window.addEventListener("popstate", changed);
  window.addEventListener(MOVED, changed);
  return () => {
    window.removeEventListener("popstate", changed);
    window.removeEventListener(MOVED, changed);
  };
}

export const usePath = () => useSyncExternalStore(subscribe, () => window.location.pathname);

export function goTo(path: string) {
  window.history.pushState(null, "", path);
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event(MOVED));
}

export function useSignedOut(onSignedOut: () => void) {
  return useCallback(
    (error: unknown): string => {
      if (error instanceof CallError && error.signedOut) {
        onSignedOut();
      }
      return error instanceof Error ? error.message : String(error);
    },
    [onSignedOut],
  );
}

export function usePolled<T>(read: () => Promise<T>, explain: (error: unknown) => string) {
  const [value, setValue] = useState<T | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const writes = useRef(0);

  const replace = useCallback((next: T) => {
    writes.current++;
    setValue(next);
    setProblem(null);
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const before = writes.current;
      try {
        const next = document.hidden ? null : await read();
        if (!stopped && next !== null && before === writes.current) {
          setValue(next);
          setProblem(null);
        }
      } catch (error) {
        if (!stopped) {
          setProblem(explain(error));
        }
      }
      if (!stopped) {
        timer = setTimeout(poll, POLL_EVERY);
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [read, explain]);

  return { value, problem, replace };
}

export function useTask(explain: (error: unknown) => string) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (step: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      await step();
      return true;
    } catch (error) {
      setProblem(explain(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, run };
}

export function useOutOfSight(target: RefObject<HTMLElement | null>) {
  const [outOfSight, setOutOfSight] = useState(false);
  useEffect(() => {
    if (!target.current) {
      return;
    }
    const observer = new IntersectionObserver((entries) => setOutOfSight(!entries.at(-1)?.isIntersecting));
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [target]);
  return outOfSight;
}

const COUNT_EVERY = 30_000;

const showCount = (count: number) => {
  document.title = titleWith(count);
  const badge = count > 0 ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.();
  badge?.catch(() => undefined);
};

export function useWaitingCount(isSignedIn: boolean, path: string) {
  useEffect(() => {
    if (!isSignedIn) {
      showCount(0);
      return;
    }
    let stopped = false;
    const count = () =>
      api
        .requests()
        .then((cards) => !stopped && showCount(cards.filter(waitsForMe).length))
        .catch(() => undefined);
    void count();
    const timer = setInterval(() => void count(), COUNT_EVERY);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [isSignedIn, path]);
}

const calmly = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

const NEAR_THE_END = "0px 0px 75% 0px";

export function useNewest(talk: RefObject<HTMLElement | null>, end: RefObject<HTMLElement | null>, count: number) {
  const seen = useRef(0);
  const isNear = useRef(true);
  const follow = useRef(false);
  const [unseen, setUnseen] = useState(false);
  const hasTalk = count > 0;

  useEffect(() => {
    if (!end.current) {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      isNear.current = entries.at(-1)?.isIntersecting ?? false;
      if (isNear.current) {
        setUnseen(false);
      }
    }, { rootMargin: NEAR_THE_END });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [end, hasTalk]);

  const goToNewest = useCallback(
    (behavior: ScrollBehavior) => {
      [...(talk.current?.querySelectorAll(".turn") ?? [])].at(-1)?.scrollIntoView({ block: "start", behavior });
      setUnseen(false);
    },
    [talk],
  );

  useEffect(() => {
    const isFirst = seen.current === 0;
    if (count > seen.current && count > 1) {
      if (isFirst || isNear.current || follow.current) {
        goToNewest(isFirst ? "auto" : calmly());
      } else {
        setUnseen(true);
      }
    }
    follow.current = false;
    seen.current = count;
  }, [count, goToNewest]);

  const followNext = useCallback(() => {
    follow.current = true;
  }, []);
  return { unseen, goToNewest: () => goToNewest(calmly()), followNext };
}

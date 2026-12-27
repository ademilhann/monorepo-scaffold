import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";
import { forgetDrafts } from "@/draft";
import { usePath, useSignedOut, useWaitingCount } from "@/hooks";
import type { User } from "@/model";
import { Header } from "@/parts/Header";
import { InviteScreen } from "@/screens/InviteScreen";
import { MetricsScreen } from "@/screens/MetricsScreen";
import { NewsScreen } from "@/screens/NewsScreen";
import { NoticesScreen } from "@/screens/NoticesScreen";
import { RequestScreen } from "@/screens/RequestScreen";
import { RequestsScreen } from "@/screens/RequestsScreen";
import { SignInScreen } from "@/screens/SignInScreen";
import { UsersScreen } from "@/screens/UsersScreen";
import { leaveDevice, resume } from "@/push";
import { shelfAt } from "@/view";

const REQUEST_PATH = /^\/requests\/(\d+)$/;
const INVITE_PATH = /^\/invite\/([\w-]+)$/;

export function App() {
  const path = usePath();
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(false);
  const signedOut = useCallback(() => setUser(null), []);
  const explain = useSignedOut(signedOut);

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setChecked(true));
  }, []);

  useWaitingCount(user !== null, path);
  const login = user?.login;
  useEffect(() => {
    if (login) {
      resume(login).catch(() => undefined);
    }
  }, [login]);

  const signOut = async () => {
    await leaveDevice();
    await api.signOut().catch(() => undefined);
    forgetDrafts();
    signedOut();
  };

  const invite = INVITE_PATH.exec(path)?.[1];
  if (invite) {
    return <InviteScreen token={invite} onDone={setUser} />;
  }
  if (!checked) {
    return null;
  }
  if (!user) {
    return <SignInScreen onDone={setUser} />;
  }
  const requestId = REQUEST_PATH.exec(path)?.[1];
  const screen = () => {
    if (requestId) {
      return <RequestScreen key={requestId} id={Number(requestId)} user={user} explain={explain} />;
    }
    if (path === "/news") {
      return <NewsScreen explain={explain} />;
    }
    if (path === "/notifications") {
      return <NoticesScreen user={user} explain={explain} />;
    }
    if (user.admin && path === "/metrics") {
      return <MetricsScreen explain={explain} />;
    }
    if (user.admin && path === "/users") {
      return <UsersScreen me={user} explain={explain} />;
    }
    return <RequestsScreen user={user} shelf={shelfAt(path) ?? { kind: "all" }} explain={explain} />;
  };
  return (
    <>
      <Header user={user} path={path} onSignOut={() => void signOut()} />
      <main>{screen()}</main>
    </>
  );
}

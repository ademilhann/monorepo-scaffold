import { useEffect, useState } from "react";
import { api } from "../api";
import { goTo } from "../hooks";
import type { User } from "../model";
import { CredentialsForm } from "../parts/CredentialsForm";
import { Door } from "../parts/Door";
import { Problem } from "../parts/Problem";

export function InviteScreen({ token, onDone }: { token: string; onDone: (user: User) => void }) {
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    api
      .invitedName(token)
      .then((invited) => setName(invited.name))
      .catch((error: Error) => setProblem(error.message));
  }, [token]);
  const accept = async (login: string, password: string) => {
    onDone(await api.acceptInvite(token, login, password));
    goTo("/");
  };
  return (
    <Door>
      <Problem text={problem} />
      {name && (
        <>
          <h1>Welcome, {name}</h1>
          <p>Choose a user name and a password. You will sign in with them from now on.</p>
          <CredentialsForm button="Create my account" hint="At least 10 characters" newPassword onSend={accept} />
        </>
      )}
    </Door>
  );
}

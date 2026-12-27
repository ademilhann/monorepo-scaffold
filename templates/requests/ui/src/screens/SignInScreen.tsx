import { api } from "../api";
import type { User } from "../model";
import { CredentialsForm } from "../parts/CredentialsForm";
import { Door } from "../parts/Door";

export function SignInScreen({ onDone }: { onDone: (user: User) => void }) {
  return (
    <Door>
      <h1>Sign in</h1>
      <CredentialsForm button="Sign in" onSend={async (login, password) => onDone(await api.signIn(login, password))} />
    </Door>
  );
}
